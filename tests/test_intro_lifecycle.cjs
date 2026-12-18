const vm = require('node:vm');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const page = fs.readFileSync(process.argv[2], 'utf8');
const code = page.includes('<script id="appIntroScript">') ? page.split('<script id="appIntroScript">')[1].split('</script>')[0] : page;
function run({nav='navigate',referrer='',stamp=0,reduced=false,hidden=false}={}) {
  let seq=0, now=100000, imageCount=0;
  const timers=new Map(), listeners={}, docListeners={}, events=[];
  const el=()=>({hidden:true, handlers:{},classList:{add(){},remove(){}},addEventListener(e,cb){this.handlers[e]=cb}});
  const splash=el(),skip=el(),host={child:null,appendChild(img){this.child=img;img.parentNode=this},removeChild(img){this.child=null;img.parentNode=null}};
  const doc={hidden,referrer,getElementById(id){return {appIntro:splash,skipAppIntro:skip,appIntroMedia:host}[id]},createElement(){imageCount++;return {}},addEventListener(e,cb){docListeners[e]=cb}};
  const context={document:doc,sessionStorage:{getItem(){return stamp},removeItem(){stamp=0}},location:{origin:'https://test',pathname:'/oddsklubben/'},performance:{getEntriesByType(){return [{type:nav}]}},URL,Event:class {constructor(type){this.type=type}},matchMedia(){return {matches:reduced}},Date:{now:()=>now},setTimeout(cb,ms){timers.set(++seq,{cb,ms});return seq},clearTimeout(i){timers.delete(i)},addEventListener(e,cb){listeners[e]=cb},dispatchEvent(e){events.push(e.type)}};
  context.window=context;vm.runInNewContext(code,context);
  function fire(ms){for(const [id,t] of timers){if(t.ms===ms){timers.delete(id);t.cb();return}}throw Error('Missing timer '+ms);}
  return {splash,skip,host,context,events,doc,listeners,fire,images:()=>imageCount,visibility(value,advance=0){now+=advance;doc.hidden=value;docListeners.visibilitychange()}};
}
let a=run();assert.equal(a.splash.hidden,false);assert.match(a.host.child.src,/webp/);a.host.child.onload();a.fire(5500);a.fire(220);assert.equal(a.splash.hidden,true);
a.visibility(true);a.visibility(false,1000);assert.equal(a.images(),2);assert.equal(a.splash.hidden,false);
a.skip.handlers.click();a.fire(220);assert.equal(a.splash.hidden,true);
let reload=run({nav:'reload'});assert.equal(reload.images(),1);
let update=run({nav:'reload',stamp:99900});assert.equal(update.images(),0);
let history=run({nav:'back_forward'});assert.equal(history.images(),0);
let internal=run({referrer:'https://test/oddsklubben/spillere.html'});assert.equal(internal.images(),0);
let motion=run({reduced:true});assert.match(motion.host.child.src,/jpg/);motion.host.child.onload();motion.fire(1500);motion.fire(220);assert.equal(motion.splash.hidden,true);
let fail=run();fail.host.child.onerror();assert.match(fail.host.child.src,/jpg/);fail.host.child.onload();fail.fire(1500);fail.fire(220);assert.equal(fail.splash.hidden,true);
let slow=run();slow.fire(4500);slow.fire(220);assert.equal(slow.splash.hidden,true);
let hidden=run({hidden:true});assert.equal(hidden.images(),0);hidden.visibility(false,1000);assert.equal(hidden.images(),1);
let back=run();back.visibility(true);back.listeners.pagehide();back.listeners.pageshow({persisted:true});back.visibility(false,2000);assert.equal(back.images(),1);
console.log('Intro lifecycle: 10 scenarios passed');
