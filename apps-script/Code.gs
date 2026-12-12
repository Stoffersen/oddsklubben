/**
 * Oddsklubben mobile app – Apps Script backend.
 *
 * Safety model:
 * - Dry-run is ON by default.
 * - Only columns A:E and I are ever written.
 * - F:H and J:K are never touched.
 * - Existing week/round rows are replaced in-place only when writes are enabled.
 *
 * Script properties:
 * SPREADSHEET_ID = target spreadsheet id
 * WRITE_ENABLED = true   (omit/anything else = dry-run)
 */
const SHEET_NAME = '📲 Rundeindtastning';
const PROGRAM_SHEET_NAME = '📅 Program 26-27';
const APP_LOG_SHEET_NAME = '📊 App-log';
const FIRST_DATA_ROW = 110;
const MAX_SCAN_ROWS = 489;


function doGet(e) {
  try {
    if (e && e.parameter && e.parameter.action === 'analytics') return json_({ok:false,error:'Brug Analytics v2'});
    const props = PropertiesService.getScriptProperties();
    const spreadsheetId = props.getProperty('SPREADSHEET_ID');
    const ss = spreadsheetId ? SpreadsheetApp.openById(spreadsheetId) : SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) throw new Error('Google Sheet kunne ikke åbnes');
    const sheet = ss.getSheetByName(PROGRAM_SHEET_NAME);
    if (!sheet) throw new Error('Fanen '+PROGRAM_SHEET_NAME+' findes ikke');
    const lastRow = Math.max(4, sheet.getLastRow());
    const values = sheet.getRange(4,1,lastRow-3,6).getDisplayValues();
    const program = [];
    values.forEach(function(row){
      const week = Number(row[0]);
      const round = String(row[1] || '').trim();
      if (!week || !round) return;
      if (round === 'Toto Cup') {
        const target = program.length && program[program.length-1].w === week ? program[program.length-1] : null;
        const toto = String(row[4] || '').split('·').map(function(x){return x.trim()}).filter(Boolean);
        if (target) target.toto = toto;
        else program.push({w:week,r:round,m:[],toto:toto,note:String(row[5]||'')});
        return;
      }
      const item = {w:week,r:round,m:[row[2],row[3]].map(function(x){return String(x||'').trim()}).filter(Boolean),note:String(row[5]||'')};
      const free = String(row[4] || '').trim();
      if (free === 'Alle') item.allFree = true;
      else if (free) item.free = free;
      program.push(item);
    });
    const entrySheet = ss.getSheetByName(SHEET_NAME);
    const saved = entrySheet ? readSavedEntries_(entrySheet) : [];
    return json_({ok:true,status:'online',writeEnabled:props.getProperty('WRITE_ENABLED')==='true',program:program,saved:saved});
  } catch (err) {
    return json_({ok:false,error:String(err && err.message || err)});
  }
}

function readSavedEntries_(sheet) {
  const last = sheet.getLastRow();
  if (last < FIRST_DATA_ROW) return [];
  const values = sheet.getRange(FIRST_DATA_ROW,1,last-FIRST_DATA_ROW+1,11).getDisplayValues();
  const saved = [];
  let currentWeek = '', currentRound = '', currentMatch = '';
  values.forEach(function(row) {
    if (String(row[0] || '').trim()) currentWeek = String(row[0]).trim();
    if (String(row[1] || '').trim()) currentRound = String(row[1]).trim();
    if (String(row[2] || '').trim()) currentMatch = String(row[2]).trim();
    const playerText = String(row[3] || '').trim();
    if (!playerText || !currentWeek || !currentRound || !currentMatch) return;
    const playerMatch = playerText.match(/Pingvinus|King|Gorilla|Kaninus|Kardinalus/);
    if (!playerMatch) return;
    saved.push({
      week:Number(currentWeek),
      round:currentRound,
      match:currentMatch,
      player:playerMatch[0],
      money:String(row[4] || '').trim(),
      result:String(row[8] || '').trim()
    });
  });
  return saved;
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (payload && payload.type === 'analytics_v2_event') return analyticsV2Event_(payload);
    if (payload && payload.type === 'analytics_v2_read') return analyticsV2Read_(payload);
    if (payload && payload.type === 'app_log') return json_({ok:true,status:'retired'});
    const normalized = normalizePayload_(payload);
    const rows = buildRows_(normalized);
    const props = PropertiesService.getScriptProperties();
    const enabled = props.getProperty('WRITE_ENABLED') === 'true';

    if (!enabled) {
      return json_({ok:true,status:'dry-run',week:normalized.week,round:normalized.round,rowCount:rows.length,preview:rows});
    }

    const spreadsheetId = props.getProperty('SPREADSHEET_ID');
    if (!spreadsheetId) throw new Error('SPREADSHEET_ID mangler i Script Properties');
    const ss = SpreadsheetApp.openById(spreadsheetId);
    const sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) throw new Error('Fanen '+SHEET_NAME+' findes ikke');

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const written = mergeEntries_(sheet, normalized);
      SpreadsheetApp.flush();
      sortStandings_(ss);
      SpreadsheetApp.flush();
      return json_({ok:true,status:'written',week:normalized.week,round:normalized.round,rowCount:written});
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ok:false,error:String(err && err.message || err)});
  }
}

function normalizePayload_(p) {
  if (!p || !Number.isInteger(Number(p.week))) throw new Error('Ugyldig uge');
  const week = Number(p.week);
  if (week < 1 || week > 53) throw new Error('Uge skal være 1-53');
  const round = String(p.round || '').trim();
  if (!round) throw new Error('Runde/aktivitet mangler');
  if (!Array.isArray(p.entries) || !p.entries.length) throw new Error('Ingen indtastninger');
  const allowed = ['Pingvinus','King','Gorilla','Kaninus','Kardinalus'];
  const entries = p.entries.map((x,i)=>{
    const player=String(x.player||'').trim(), match=String(x.match||'').trim();
    const rawMoney=x.money;
    const money=(rawMoney===null || rawMoney===undefined || rawMoney==='') ? null : Number(rawMoney);
    const result=String(x.result||'').trim().replace('–','-');
    if(!allowed.includes(player)) throw new Error('Ukendt spiller på linje '+(i+1));
    if(!match) throw new Error('Kamp mangler på linje '+(i+1));
    if(money!==null && (!Number.isFinite(money)||money<0)) throw new Error('Ugyldigt Kr-beløb på linje '+(i+1));
    if(result && !/^\d+-\d+$/.test(result)) throw new Error('Ugyldigt resultat på linje '+(i+1));
    return {match:match,player:player,money:money,result:result};
  }).filter(e=>e.money!==null || e.result);
  if(!entries.length) throw new Error('Ingen udfyldte indtastninger');
  return {week:week,round:round,entries:entries};
}

function buildRows_(p) {
  const emoji={Pingvinus:'🐧 Pingvinus',King:'👑 King',Gorilla:'🦍 Gorilla',Kaninus:'🐰 Kaninus',Kardinalus:'🙏 Kardinalus'};
  const rows=[];
  let previousMatch=null;
  p.entries.forEach((e,i)=>{
    const firstOfMatch=e.match!==previousMatch;
    rows.push([
      p.week,
      i===0?p.round:'',
      firstOfMatch?e.match:'',
      emoji[e.player],
      e.money,
      firstOfMatch?e.result:''
    ]);
    previousMatch=e.match;
  });
  return rows;
}

function sortStandings_(ss) {
  const table=ss.getSheetByName('Tabellen');
  if(!table) throw new Error('Fanen Tabellen findes ikke');
  // Sort only self-contained ranking blocks. Keep section headers/layout untouched.
  // Champions League: points -> goal difference -> goals scored.
  table.getRange(4,1,5,6).sort([{column:2,ascending:false},{column:6,ascending:false},{column:3,ascending:false}]);
  // Season money and goals are simple descending leaderboards.
  table.getRange(11,1,5,2).sort({column:2,ascending:false});
  table.getRange(18,1,5,2).sort({column:2,ascending:false});
  // Fewest conceded -> goal difference -> most won kroner.
  // Goal difference and winnings are derived from the same player rows in the league block,
  // so rank names here from the current league data rather than guessing a generic sheet sort.
  const league=table.getRange(4,1,5,6).getValues();
  const byName={};
  league.forEach(r=>{byName[String(r[0]).trim()]={against:Number(r[3])||0,diff:Number(r[5])||0,money:Number(r[4])||0};});
  // Use temporary helper columns Y:AA so Range.sort moves formulas instead of replacing them with values.
  const bur=table.getRange(42,1,5,2).getValues();
  const burHelpers=bur.map(r=>{
    const x=byName[String(r[0]).trim()]||{against:0,diff:0,money:0};
    return [x.against,x.diff,x.money];
  });
  table.getRange(42,23,5,3).setValues(burHelpers);
  table.getRange(42,1,5,25).sort([{column:23,ascending:true},{column:24,ascending:false},{column:25,ascending:false}]);
  table.getRange(42,23,5,3).clearContent();
  // Jule Cup: most won kroner in weeks 46–49, then current league placement.
  const leagueRank={}; league.forEach((r,i)=>leagueRank[String(r[0]).trim()]=i+1);
  const jule=table.getRange(49,1,5,2).getValues();
  table.getRange(49,23,5,1).setValues(jule.map(r=>[leagueRank[String(r[0]).trim()]||99]));
  table.getRange(49,1,5,23).sort([{column:2,ascending:false},{column:23,ascending:true}]);
  table.getRange(49,23,5,1).clearContent();
}

function mergeEntries_(sheet,p) {
  const last=Math.max(FIRST_DATA_ROW,Math.min(sheet.getLastRow(),FIRST_DATA_ROW+MAX_SCAN_ROWS-1));
  const values=sheet.getRange(FIRST_DATA_ROW,1,last-FIRST_DATA_ROW+1,9).getDisplayValues();
  let week='',round='',match='';
  const rows=[];
  values.forEach((r,i)=>{
    if(String(r[0]).trim()) week=String(r[0]).trim();
    if(String(r[1]).trim()) round=String(r[1]).trim();
    if(String(r[2]).trim()) match=String(r[2]).trim();
    rows.push({row:FIRST_DATA_ROW+i,week:week,round:round,match:match,player:String(r[3]).replace(/^[^A-Za-zÆØÅæøå]+\s*/,'').trim(),isMatchHead:!!String(r[2]).trim()});
  });
  let writes=0;
  p.entries.forEach(e=>{
    const target=rows.find(r=>r.week===String(p.week) && r.round===p.round && r.match===e.match && r.player===e.player);
    if(!target) throw new Error('Kunne ikke finde eksisterende række for '+e.player+' · '+e.match+'. Manuel kontrol kræves.');
    if(e.money!==null){ sheet.getRange(target.row,5).setValue(e.money); writes++; }
    if(e.result){
      const head=rows.find(r=>r.week===String(p.week) && r.round===p.round && r.match===e.match && r.isMatchHead);
      if(!head) throw new Error('Kunne ikke finde kampens hovedrække for '+e.match);
      sheet.getRange(head.row,9).setValue(e.result); writes++;
    }
  });
  return writes;
}

function findTargetBlock_(sheet, week, round) {
  const last=Math.max(FIRST_DATA_ROW,Math.min(sheet.getLastRow(),FIRST_DATA_ROW+MAX_SCAN_ROWS-1));
  const values=sheet.getRange(FIRST_DATA_ROW,1,last-FIRST_DATA_ROW+1,2).getDisplayValues();
  let firstBlank=null,start=null,count=0;
  for(let i=0;i<values.length;i++){
    const row=FIRST_DATA_ROW+i, w=String(values[i][0]).trim(), r=String(values[i][1]).trim();
    if(firstBlank===null && !w && !r) firstBlank=row;
    if(start===null && w===String(week) && r===round){start=row;count=1;continue}
    if(start!==null && row>start){
      if(w || r) break;
      count++;
    }
  }
  if(start!==null) return {startRow:start,existingCount:count};
  return {startRow:firstBlank || last+1,existingCount:0};
}

function writeRows_(sheet,startRow,rows) {
  // Never write formula/helper columns. Visible input columns are split deliberately.
  const left=rows.map(r=>r.slice(0,5));
  const results=rows.map(r=>[r[5]]);
  sheet.getRange(startRow,1,rows.length,5).setValues(left); // A:E
  sheet.getRange(startRow,9,rows.length,1).setValues(results); // I
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}


function logAppEvent_(payload) {
  var props = PropertiesService.getScriptProperties();
  var spreadsheetId = props.getProperty('SPREADSHEET_ID');
  var ss = spreadsheetId ? SpreadsheetApp.openById(spreadsheetId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) return;
  var sheet = ss.getSheetByName(APP_LOG_SHEET_NAME);
  if (!sheet) return;
  var eventName = String(payload.event || '').trim().slice(0,80);
  if (!eventName) return;
  var page = String(payload.page || '').trim().slice(0,80);
  var installation = String(payload.installation || '').trim().slice(0,100);
  var version = String(payload.version || '').trim().slice(0,40);
  var detail = String(payload.detail || '').trim().slice(0,250);
  sheet.appendRow([new Date(), eventName, page, installation, version, detail]);
}


function analytics_(e) {
  var props = PropertiesService.getScriptProperties();
  var supplied = String((e && e.parameter && e.parameter.key) || '');
  var expected = String(props.getProperty('ADMIN_ANALYTICS_KEY') || '');
  if (!expected || supplied !== expected) return json_({ok:false,error:'Ikke autoriseret'});

  var spreadsheetId = props.getProperty('SPREADSHEET_ID');
  var ss = spreadsheetId ? SpreadsheetApp.openById(spreadsheetId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) return json_({ok:false,error:'Google Sheet kunne ikke åbnes'});
  var sheet = ss.getSheetByName(APP_LOG_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return json_({ok:true,total:0,unique:0,today:0,last7:0,last30:0,pages:[],recent:[]});

  var lastRow = sheet.getLastRow();
  var firstRow = Math.max(2,lastRow-4999);
  var rows = sheet.getRange(firstRow,1,lastRow-firstRow+1,6).getValues();
  var now = new Date(), todayStart = new Date(now.getFullYear(),now.getMonth(),now.getDate());
  var d7 = new Date(now.getTime()-7*86400000), d30 = new Date(now.getTime()-30*86400000);
  var unique = {}, pages = {}, today=0, last7=0, last30=0, recent=[];
  rows.forEach(function(r){
    var ts=r[0] instanceof Date?r[0]:new Date(r[0]), event=String(r[1]||''), page=String(r[2]||''), id=String(r[3]||'');
    if (!ts || isNaN(ts.getTime())) return;
    if(id) unique[id]=1;
    if(ts>=todayStart) today++;
    if(ts>=d7) last7++;
    if(ts>=d30) last30++;
    if(page) pages[page]=(pages[page]||0)+1;
    if(recent.length<50) recent.push({time:ts.toISOString(),event:event,page:page});
  });
  recent = rows.slice(-50).reverse().map(function(r){var ts=r[0] instanceof Date?r[0]:new Date(r[0]);return {time:ts&&!isNaN(ts.getTime())?ts.toISOString():'',event:String(r[1]||''),page:String(r[2]||'')}});
  var pageList=Object.keys(pages).map(function(k){return {page:k,count:pages[k]}}).sort(function(a,b){return b.count-a.count});
  return json_({ok:true,total:rows.length,unique:Object.keys(unique).length,today:today,last7:last7,last30:last30,pages:pageList,recent:recent});
}

// Analytics v2 is isolated from round-entry data. Configure a PRIVATE separate spreadsheet.
const ANALYTICS_V2_PAGES=['forside','rundeindtastning','aktuel-stilling','saesonprogram','spilforslag','all-time','pokaler','profiler','rom','spillere','ture','regler','website','skaeve','andet'];
const ANALYTICS_V2_REGIONS=['Hovedstaden','Sjælland','Syddanmark','Midtjylland','Nordjylland','Udlandet','Ikke angivet'];
function analyticsV2Sheet_(){
  const id=PropertiesService.getScriptProperties().getProperty('ANALYTICS_SPREADSHEET_ID');
  if(!id)throw new Error('Statistik er ikke konfigureret');
  const ss=SpreadsheetApp.openById(id);
  const sheet=ss.getSheetByName('Analytics');
  if(!sheet)throw new Error('Analytics-fanen mangler');
  return sheet;
}
function analyticsV2Event_(p){
  const events=['app_open','page_view','active_time'];
  if(!events.includes(p.event)||!ANALYTICS_V2_PAGES.includes(p.page)||!['iOS','Android','Computer/andet'].includes(p.device)||!ANALYTICS_V2_REGIONS.includes(p.region)||! /^[a-f0-9-]{32,36}$/i.test(String(p.installation))||! /^[a-f0-9-]{32,36}$/i.test(String(p.session)))return json_({ok:false,error:'Ugyldig hændelse'});
  const seconds=p.event==='active_time'?Number(p.seconds):0;
  if(!Number.isInteger(seconds)||seconds<0||seconds>1800)return json_({ok:false,error:'Ugyldig varighed'});
  const lock=LockService.getScriptLock();lock.waitLock(5000);
  try{analyticsV2Sheet_().appendRow([new Date(),p.event,p.page,p.installation,p.session,p.device,p.region,seconds]);return json_({ok:true})}finally{lock.releaseLock()}
}
function analyticsV2Summary_(rows,now,days){
  const cutoff=now-days*86400000,ids=new Set(),sessions=new Set(),devices={},regions={},pages={},daily={};let opens=0,views=0,seconds=0;
  rows.forEach(r=>{const t=new Date(r[0]).getTime();if(!Number.isFinite(t)||t<cutoff||t>now)return;
    const event=String(r[1]),page=String(r[2]),id=String(r[3]),session=String(r[4]),device=String(r[5]),region=String(r[6]);
    if(!['app_open','page_view','active_time'].includes(event))return;
    if(id)ids.add(id);if(session)sessions.add(session);
    if(event==='app_open'){opens++;const day=Utilities.formatDate(new Date(t),'Europe/Copenhagen','yyyy-MM-dd');daily[day]=(daily[day]||0)+1;devices[device]=(devices[device]||0)+1;regions[region]=(regions[region]||0)+1}
    if(event==='page_view'){views++;pages[page]=(pages[page]||0)+1}
    if(event==='active_time')seconds+=Math.min(1800,Math.max(0,Number(r[7])||0));
  });
  const list=o=>Object.keys(o).map(k=>({name:k,count:o[k]})).sort((a,b)=>b.count-a.count);
  return {ok:true,days,opens,views,unique:ids.size,sessions:sessions.size,averageSeconds:sessions.size?Math.round(seconds/sessions.size):0,pages:list(pages),devices:list(devices),regions:list(regions),daily:Object.keys(daily).sort().map(k=>({name:k,count:daily[k]}))};
}
function analyticsV2Read_(p){
  const expected=PropertiesService.getScriptProperties().getProperty('ADMIN_ANALYTICS_KEY')||'';
  if(expected.length<20||String(p.key||'')!==expected)return json_({ok:false,error:'Adgang afvist'});
  const days=[7,30,90].includes(Number(p.days))?Number(p.days):30,sheet=analyticsV2Sheet_(),n=sheet.getLastRow();
  return json_(analyticsV2Summary_(n>1?sheet.getRange(2,1,n-1,8).getValues():[],Date.now(),days));
}
function analyticsV2Prune(){
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try{const sheet=analyticsV2Sheet_(),n=sheet.getLastRow();if(n<2)return;const rows=sheet.getRange(2,1,n-1,1).getValues(),cutoff=Date.now()-90*86400000;
    for(let i=rows.length-1;i>=0;){if(new Date(rows[i][0]).getTime()>=cutoff){i--;continue}let end=i;while(i>=0&&!(new Date(rows[i][0]).getTime()>=cutoff))i--;sheet.deleteRows(i+3,end-i)}
  }finally{lock.releaseLock()}
}
function setupAnalyticsV2(){
  const id=PropertiesService.getScriptProperties().getProperty('ANALYTICS_SPREADSHEET_ID');if(!id)throw new Error('Angiv separat privat regneark');
  const ss=SpreadsheetApp.openById(id);if(id===PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID'))throw new Error('Brug separat regneark');
  const sheet=ss.getSheetByName('Analytics')||ss.insertSheet('Analytics');if(sheet.getLastRow()===0)sheet.appendRow(['Tidspunkt','Hændelse','Side','Installation','Session','Enhed','Landsdel','Sekunder']);
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='analyticsV2Prune'))ScriptApp.newTrigger('analyticsV2Prune').timeBased().everyDays(1).create();
}
