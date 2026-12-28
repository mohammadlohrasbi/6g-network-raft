'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const d=require('./dynamic-c'),fig=require('../public/c-figures');
const base={users:5,iot:10,seconds:100,population:{phone:.2,sensor:.1},speed:0,limit:8};
const cfg=(extra={})=>d.config({...base,...extra});
const preview=extra=>d.preview(cfg(extra));
const sites=preview().sites;
test('device clocks, independent identities, deterministic per-device location and derived load',()=>{
 for(const users of [5,10,20]){
   const r=preview({users,tps:19});
   a.equal(r.config.tps,users*.2+1);
   a.equal(r.rows.length,users*20+100);
   a.equal(r.rows.length,r.planned);
   a.ok(r.rows.every((x,i)=>x.outcome==='planned'&&x.kind==='flow'&&x.due<100000&&(!i||r.rows[i-1].due<=x.due)));
   for(const id of new Set(r.rows.map(x=>x.device))){
     const list=r.rows.filter(x=>x.device===id);
     a.equal(list.length,list[0].sensor?10:20);
     a.deepEqual(list.slice(0,6).map(x=>x.step),[0,1,2,3,4,0]);
     a.equal(list[1].due-list[0].due,list[0].sensor?10000:5000);
   }
 }
 const sensor=r=>r.rows.find(x=>x.device.endsWith('-S1'));
 a.equal(sensor(preview()).x,sensor(preview({users:10})).x);
 a.equal(preview({users:100,iot:200,population:{phone:.04,sensor:.01}}).planned,600);
});
test('population rejects incompatible scheduling, malformed and excessive rates',()=>{
 for(const x of [{users:201},{eco:true},{test:{name:'suite'}},{waitForSlot:true},{finishFlows:true},{population:null},
 {population:{phone:.123,sensor:.1}},{population:{phone:0,sensor:.1}},{population:{phone:2,sensor:2}},
 {seconds:600,population:{phone:1,sensor:1}}])a.throws(()=>cfg(x));
});
async function simulate(c,send,customSleep,pair){
 let now=0;
 const r=d.newRun(c,'mock');
 const queue=[];
 const sleep=n=>new Promise(wake=>queue.push({at:now+Math.max(n,0),wake}));
 let done=false;
 const execution=d.execute(r,{sites:async()=>sites,send:(x,args)=>send(x,args,sleep),close:async()=>{}},()=>{},()=>now,sleep,pair).finally(()=>done=true);
 while(!done){
   await new Promise(setImmediate);
   if(done)break;
   const event=queue.sort((a,b)=>a.at-b.at).shift();
   a.ok(event,'blocked with no future wake-up');
   now=event.at;customSleep?.(now,r);event.wake();
 }
 await execution;
 return r;
}
test('independent device chains use actual IDs and send modeled signal only on opt in',async()=>{
 const r=await simulate(cfg({population:{...base.population,radio:true}}),async(x,args)=>{
   a.equal(args[0],x.device);
   a.ok(x.start>=x.airStart+x.airMs);
   if(x.contract==='LocationBasedSignalStrength')a.equal(args[1],String(x.rssDbm));
   return 'valid';
 });
 a.equal(r.status,'finished');a.equal(r.completedDevices,15);
 a.ok(fig.measure(r,[]).values.uplink>0);
 a.equal(fig.measure(preview(),[]).values.uplink,null);
});
test('a pending device never borrows a different clock and resumes only after response',async()=>{
 let release;
 const r=await simulate(cfg(),x=>x.seq===0?new Promise(f=>release=f):'valid',n=>{if(n>12000&&release)release('valid')});
 const first=r.rows[0].device;
 const skipped=r.rows.filter(x=>x.diagnostic==='device_pending');
 a.ok(skipped.length);a.ok(skipped.every(x=>x.device===first&&x.start==null));
 a.equal(r.rows.filter(x=>x.device===first&&x.start!=null)[1].step,1);
 a.equal(r.status,'partial');
});
test('cancel during radio delay sends no Fabric proposal',async()=>{
 let calls=0;
 const r=await simulate(cfg({population:{...base.population,radio:true}}),()=>{calls++;return 'valid'},(n,r)=>{if(r.rows.length)r.stop=true});
 a.equal(calls,0);a.equal(r.status,'stopped');
 a.equal(r.rows[0].diagnostic,'cancel_before_gateway');
});
test('one companion starts alongside C, drains, and ends a cycle early',async()=>{
 let starts=0,finished=false;
 const pair={info:{cycles:2,status:'finished'},start(){starts++},done:false,finish(){finished=true}};
 const r=await simulate(cfg(),async x=>{if(x.seq===12)pair.done=true;return 'valid'},null,pair);
 a.equal(starts,1);a.ok(finished);a.equal(r.planned,400);a.ok(r.rows.length<400);
});
test('history accepts only matching per-device rates, isolates shared-load runs and radio models',()=>{
 const sig=(extra)=>fig.signature({config:cfg(extra)},'users');
 a.equal(sig(),sig({users:10}));a.notEqual(sig(),sig({population:{phone:.1,sensor:.1}}));
 a.notEqual(sig(),sig({population:{...base.population,radio:true}}));
 a.notEqual(sig(),fig.signature({config:d.config()},'users'));
});
test('form, preview, device report and CSV retain their population and ordinary states',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../public/dynamic-c.js'),'utf8');
 const elements={};
 function make(){return {value:0,checked:false,parentNode:{},closest(){return this},querySelector(){return this},dispatchEvent(){},append(cell){(this.cells??=[]).push(cell)},replaceChildren(...rows){this.rows=rows}}}
 const $=key=>elements[key]??=make();
 const ctx={document:{getElementById:$,createElement:make},pairedUI:{values:()=>null},Event:class{},download:(e,text)=>ctx.csv=text};
 vm.runInNewContext(js.slice(0,js.indexOf('function draw()'))+js.slice(js.indexOf('function deviceReport('),js.indexOf('function download('))+';this.values=values;',ctx);
 for(const [k,v] of Object.entries({users:5,iot:10,phoneRate:.2,sensorRate:.1,seconds:100,seed:42,speed:0,limit:8,tps:17}))$(k).value=v;
 $('popMode').checked=true;ctx.switchPopulation();
 const r=d.preview(d.config(ctx.values()));
 a.equal(r.planned,200);a.ok($('tps').disabled);
 ctx.deviceReport(r);a.equal($('popBody').rows.length,15);
 $('popCsv').onclick();a.equal(ctx.csv.split('\r\n').length,16);
 a.match(ctx.csv,/preview,preview,U1,0.2,20,,,/);
 $('popMode').checked=false;ctx.switchPopulation();a.equal(ctx.values().population,undefined);
 a.equal($('tps').disabled,false);a.equal(ctx.values().tps,17);
});
test('1800 arrivals with 3 places and 2.2s service queue exactly once, preserving device order',async()=>{
 const p={phone:.2,sensor:.1,queue:true};
 const c=cfg({users:50,iot:20,seconds:150,limit:3,population:p});
 const active=new Set();
 let peak=0;
 const r=await simulate(c,async(x,args,sleep)=>{
   a.ok(!active.has(x.device));active.add(x.device);peak=Math.max(peak,active.size);
   await sleep(2200);active.delete(x.device);return 'valid';
 });
 a.equal(peak,3);a.equal(r.status,'finished');a.equal(r.unstarted,0);
 a.equal(r.rows.length,1800);a.ok(r.elapsed>150000);
 a.ok(r.rows.every((x,i)=>x.seq===i&&x.outcome==='valid'&&x.waitMs===x.start-x.due));
 a.ok(r.rows.at(-1).waitMs>0);
});
test('queue waits for the same device with spare places and respects the deadline',async()=>{
 const population={phone:1,sensor:.1,queue:true,radio:true};
 const c=cfg({users:1,iot:1,seconds:10,population});
 const run=ms=>simulate(c,async(x,args,sleep)=>{await sleep(ms);return 'valid'});
 const r=await run(1500);
 a.equal(r.status,'finished');a.equal(r.rows.length,11);
 a.ok(r.rows[1].airStart>=r.rows[0].end);
 a.ok(r.rows.every(x=>x.waitMs===x.airStart-x.due));
 const cut=await run(15000);a.equal(cut.status,'stopped');a.ok(cut.unstarted>0);
 a.throws(()=>cfg({population:{...population,queue:'false'}}));
});
test('companion completion closes the queue without replay',async()=>{
 const pair={info:{cycles:2,status:'finished'},start(){},done:false,finish(){}};
 const r=await simulate(cfg({limit:1,population:{...base.population,queue:true}}),async(x,args,sleep)=>{await sleep(3000);pair.done=true;return 'valid'},null,pair);
 a.equal(r.rows.length,1);a.equal(r.unstarted,399);
});
test('finite FIFO telemetry counts occupied places separately, including stop with backlog',()=>{
 const queue=require('../public/c-backlog');
 const config=cfg({population:{...base.population,queue:true,drain:true}});
 const r={config,elapsed:500,arrivals:[10,20,30,40,50],admissionEnd:40,rows:[{start:10},{airStart:30,start:45}]};
 const q=queue(r);
 a.equal(q.generated,4);a.equal(q.waiting,2);a.equal(q.peak,2);a.equal(q.oldest,10);
 a.equal(fig.measure(r,[]).values.peakQueue,2);
 a.equal(fig.measure(r,[]).values.generated,8);
 a.equal(queue({...r,mode:'preview'}),null);
});
test('draining a population run keeps both schedules independent, with bounded timeout',async()=>{
 const c=cfg({seconds:10,population:{...base.population,queue:true,drain:true}});
 for(const finishAt of [3000,16000,999999]){
   const pair={info:{cycles:1,status:'running'},start(){},done:false,cancel(){this.info.status='cancelled'},finish(){}};
   const r=await simulate(c,async()=> 'valid',n=>{if(n>=finishAt){pair.done=true;pair.info.status='finished'}},pair);
   a.equal(r.rows.length,20);a.equal(r.unstarted,0);
   a.equal(r.status,finishAt>120000?'stopped':'finished');
   a.equal(r.elapsed,Math.min(120000,Math.max(10000,finishAt)));
 }
});
test('suite form locks FIFO and draining, lists 16, resets consent, previews and narrows retry choices',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const read=k=>fs.readFileSync(path.join(__dirname,'../public/'+k+'.js'),'utf8');
 const nodes={};
 function make(){return {checked:false,disabled:false,value:'',style:{},children:[],add(o){this.append(o)},parentNode:{},closest(){return this},append(...xs){this.children.push(...xs)},replaceChildren(...xs){this.children=xs},dispatchEvent(e){this['on'+e.type]?.()},set id(v){nodes[v]=this}}}
 const $=key=>nodes[key]??=make();
 const ctx={document:{getElementById:$,createElement:make},Option:class{},Event:class{constructor(type){this.type=type}}};
 const js=read('dynamic-c');
 vm.runInNewContext(read('dynamic-suite')+'\n'+read('dynamic-tests')+'\n'+js.slice(0,js.indexOf('function draw()'))+';this.values=values;this.s=suiteUI;pairedUI.init({});',ctx);
 for(const [k,v] of Object.entries({users:50,iot:20,phoneRate:.2,sensorRate:.1,seconds:150,seed:42,speed:15,limit:8,tps:17}))$(k).value=v;
 $('pairName').value='suite';$('popMode').checked=true;ctx.switchPopulation();$('suiteAll').onclick();ctx.budget();
 const v=ctx.values();
 a.equal(v.test.names.length,16);a.equal(v.test.cycles,1);a.equal(v.test.confirmFault,false);
 a.equal(d.config(v).population.drain,true);
 a.ok($('popQueue').disabled&&$('popDrain').disabled);
 a.match($('budget').textContent,/28800/);
 $('faultCheck').checked=$('allow').checked=true;ctx.s.select(['payload']);
 a.equal(ctx.values().test.names.join(),'payload');a.equal($('allow').checked,false);a.equal($('faultCheck').checked,false);
});
