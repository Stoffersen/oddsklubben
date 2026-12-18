// Android-size Chromium smoke test. Does not require a physical device or npm packages.
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path"), os=require("node:os"), http=require("node:http");
const {spawn}=require("node:child_process");
const root=path.resolve(__dirname,".."), sleep=ms=>new Promise(r=>setTimeout(r,ms));
const mime={".html":"text/html",".js":"application/javascript",".css":"text/css",".jpg":"image/jpeg",".png":"image/png",".json":"application/json",".webmanifest":"application/manifest+json",".svg":"image/svg+xml"};
const server=http.createServer((req,res)=>{
 let file=path.resolve(root,"."+new URL(req.url,"http://localhost").pathname);
 if(file===root)file=path.join(root,"index.html");
 if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 try{if(fs.statSync(file).isDirectory())file=path.join(file,"index.html");res.setHeader("Content-Type",mime[path.extname(file)]||"application/octet-stream");res.end(fs.readFileSync(file));}catch(e){res.writeHead(404);res.end();}
});
async function until(fn,ms=12000){let end=Date.now()+ms;while(Date.now()<end){try{let x=await fn();if(x)return x}catch(e){}await sleep(100)}throw Error("Timed out waiting for page condition")}
(async()=>{
 let chrome,ws,profile;
 try{
  await new Promise(r=>server.listen(0,"127.0.0.1",r));let url="http://127.0.0.1:"+server.address().port+"/";
  profile=fs.mkdtempSync(path.join(os.tmpdir(),"android-intro-"));
  chrome=spawn(process.env.CHROME_BIN||"google-chrome",["--headless=new","--no-sandbox","--disable-dev-shm-usage","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore"});
  chrome.on("error",e=>console.error(e));
  let port=await until(()=>{let p=path.join(profile,"DevToolsActivePort");return fs.existsSync(p)&&fs.readFileSync(p,"utf8").split("\n")[0]});
  let tabs=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
  ws=new WebSocket(tabs.find(t=>t.type==="page").webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{ws.addEventListener("open",ok,{once:true});ws.addEventListener("error",fail,{once:true})});
  let seq=0,pending=new Map();
  ws.addEventListener("message",e=>{let m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){let {ok,fail}=pending.get(m.id);pending.delete(m.id);m.error?fail(Error(JSON.stringify(m.error))):ok(m.result)}});
  function send(method,params={}){return new Promise((ok,fail)=>{let id=++seq;pending.set(id,{ok,fail});ws.send(JSON.stringify({id,method,params}))})}
  async function ev(expression){let r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setUserAgentOverride",{userAgent:"Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",platform:"Android"});
  await send("Emulation.setDeviceMetricsOverride",{width:393,height:873,deviceScaleFactor:2.75,mobile:true,screenWidth:393,screenHeight:873});
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  await send("Page.navigate",{url});
  await until(()=>ev('!!document.querySelector("#appIntroCanvas") && !document.querySelector("#appIntro").hidden'));
  let info=await ev('({ua:navigator.userAgent,width:innerWidth,height:innerHeight,touch:navigator.maxTouchPoints})');console.log("Android emulation:",info);assert(info.ua.includes("Android"));assert(info.width===393);assert(info.touch>0);
  let sample='document.querySelector("#appIntroCanvas")?.toDataURL()';
  let distinct=new Set();
  for(let i=0;i<15;i++){if(await ev('document.querySelector("#appIntro").hidden'))break;distinct.add(await ev(sample));await sleep(180);}
  console.log("Distinct canvas frames sampled:",distinct.size);assert(distinct.size>=4,"Intro must visibly animate rather than show a static image");
  await until(()=>ev('document.querySelector("#appIntro").hidden && getComputedStyle(document.querySelector("#home")).display!=="none"'));
  console.log("PASS: animation completes and shows home");
  await ev('document.querySelector("#openProgram").click()');
  await until(()=>ev('getComputedStyle(document.querySelector("#home")).display==="none"'));
  await ev('document.querySelector("#backProgram").click()');
  assert(await ev('document.querySelector("#appIntro").hidden'));
  console.log("PASS: no replay on internal navigation");
  await until(()=>ev('!!navigator.serviceWorker.controller'));
  await sleep(500);
  await send("Page.reload");
  await until(()=>ev('!!document.querySelector("#appIntro")&&!document.querySelector("#appIntro").hidden'));
  await ev('document.querySelector("#skipAppIntro").click()');
  await until(()=>ev('document.querySelector("#appIntro").hidden'));
  console.log("PASS: manual reopen starts intro and skip returns to home");
 }finally{if(ws)ws.close();if(chrome)chrome.kill();server.close();if(profile){await sleep(300);try{fs.rmSync(profile,{recursive:true,force:true})}catch(e){}}}
})().catch(e=>{console.error(e);process.exitCode=1;});
