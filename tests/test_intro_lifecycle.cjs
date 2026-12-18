const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
const page=fs.readFileSync(process.argv[2],'utf8');
const code=page.includes('<script id="appIntroScript">')?page.split('<script id="appIntroScript">')[1].split('</script>')[0]:page;
function run({nav='navigate',referrer='',stamp=0,hidden=false}={}){
 let seq=0,now=100000;
 const timers=new Map(),rafs=new Map(),listeners={},docListeners={},events=[],images=[],draws=[];
 const el=()=>({hidden:true,handlers:{},classList:{add(){},remove(){}},addEventListener(e,cb){this.handlers[e]=cb}});
 const splash=el(),skip=el(),canvas={getContext(){return {fillRect(){},clearRect(){},drawImage(img,x,y){draws.push([img.src,x,y])}}}};
 const doc={hidden,referrer,getElementById(id){return {appIntro:splash,skipAppIntro:skip,appIntroCanvas:canvas}[id]},addEventListener(e,cb){docListeners[e]=cb}};
 const context={document:doc,sessionStorage:{getItem(){return stamp},removeItem(){stamp=0}},location:{origin:'https://test',pathname:'/oddsklubben/'},performance:{getEntriesByType(){return [{type:nav}]}},URL,Event:class{constructor(type){this.type=type}},Image:class{constructor(){images.push(this)}},Date:{now:()=>now},setTimeout(cb,ms){timers.set(++seq,{cb,ms});return seq},clearTimeout(i){timers.delete(i)},requestAnimationFrame(cb){rafs.set(++seq,cb);return seq},cancelAnimationFrame(i){rafs.delete(i)},addEventListener(e,cb){listeners[e]=cb},dispatchEvent(e){events.push(e.type)}};
 context.window=context;vm.runInNewContext(code,context);
 function fire(ms){for(const [id,t] of timers){if(t.ms===ms){timers.delete(id);t.cb();return}}throw Error('Missing timer '+ms);}
 function frame(t){const [id,cb]=rafs.entries().next().value;rafs.delete(id);cb(t);}
 return {splash,skip,canvas,images,draws,context,events,doc,listeners,fire,frame,load(){images.filter(i=>i.onload).forEach(i=>i.onload())},visibility(value,advance=0){now+=advance;doc.hidden=value;docListeners.visibilitychange()}};
}
let a=run();assert.equal(a.splash.hidden,false);assert.equal(a.images.length,6);a.load();a.frame(100);a.frame(1100);a.frame(2850);a.frame(5600);
assert.deepEqual(a.draws.map(x=>[Number(x[0].match(/frames-(\d+)/)[1]),x[1],x[2]]),[[0,0,0],[1,0,0],[2,1200,1200],[5,400,800]]);
a.fire(220);assert.equal(a.splash.hidden,true);assert.equal(a.events.length,1);
a.visibility(true);a.visibility(false,1000);assert.equal(a.images.length,12);assert.equal(a.splash.hidden,false);a.skip.handlers.click();a.fire(220);assert.equal(a.splash.hidden,true);
let reload=run({nav:'reload'});assert.equal(reload.images.length,6);
let update=run({nav:'reload',stamp:99900});assert.equal(update.images.length,0);
let history=run({nav:'back_forward'});assert.equal(history.images.length,0);
let internal=run({referrer:'https://test/oddsklubben/spillere.html'});assert.equal(internal.images.length,0);
let fail=run();fail.images[0].onerror();fail.fire(220);assert.equal(fail.splash.hidden,true);
let slow=run();slow.fire(6000);slow.fire(220);assert.equal(slow.splash.hidden,true);
let hidden=run({hidden:true});assert.equal(hidden.images.length,0);hidden.visibility(false,1000);assert.equal(hidden.images.length,6);
let back=run();back.visibility(true);back.listeners.pagehide();back.listeners.pageshow({persisted:true});back.visibility(false,2000);assert.equal(back.images.length,6);
console.log('Intro lifecycle: frame progression and 9 navigation/failure scenarios passed');
