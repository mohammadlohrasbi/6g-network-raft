'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const d=require('./dynamic-c');
const cfg=d.config(),demo=d.preview(cfg);
test('preview covers the catalog with no fabricated Fabric confirmations',()=>{
 assert.equal(d.targets.length,90);
 assert.equal(new Set(demo.rows.map(x=>x.channel)).size,20);
 assert.equal(new Set(demo.rows.map(x=>x.contract)).size,86);
 assert.equal(new Set(demo.rows.map(x=>x.channel+'/'+x.contract)).size,90);
 assert.ok(demo.rows.every(x=>x.fn&&x.outcome==='planned'&&x.ms==null));
 assert.deepEqual([1,2,3,4].map(p=>demo.rows.filter(x=>x.phase===p).length),[38,75,150,37]);
 assert.ok(demo.rows.some(x=>x.handover));
 assert.ok(demo.rows.every(x=>x.contract==='GetPolicy'?x.op==='read':x.op==='write'));
});
test('fixed seed reproduces positions, tasks and weight selection',()=>{
 const c=d.config({weights:[100,0,0,0,0,0,0,0,0]});
 const run=d.preview(c);
 assert.ok(run.rows.filter(x=>x.kind==='weighted').every(x=>x.group==='radio'));
 const series=r=>r.rows.map(x=>[x.contract,x.x,x.y,x.handover]);
 assert.deepEqual(series(run),series(d.preview(c)));
 for(const sensor of new Set(run.rows.filter(x=>x.sensor).map(x=>x.device)))
  assert.equal(new Set(run.rows.filter(x=>x.device===sensor).map(x=>x.x+','+x.y)).size,1);
});
test('bounds and incomplete topology fail closed',()=>{
 for(const option of [{users:0},{speed:-1},{limit:999},{tps:1.2},{seconds:0},{tps:20,seconds:600},{weights:[10]}])
   assert.throws(()=>d.config(option));
 assert.throws(()=>d.layout([]));
});
async function simulate(send,opts={},sample=()=>{}){
 let clock=0,closed=false;
 const run=d.newRun(d.config(opts),'mock');
 await d.execute(run,{sites:async()=>demo.sites,send:(r,a)=>send(r,a,run),close:async()=>{closed=true;}},sample,
  ()=>clock,async n=>{clock+=Math.max(0,n);await new Promise(setImmediate);});
 assert.ok(closed);return run;
}
test('successful mock commits, one read-only target, stable IDs, ordered stages',async()=>{
 const r=await simulate((x,args)=>{
   assert.equal(args.length,d.targets.find(t=>t.id===x.channel+'/'+x.contract).params.length);
   if(x.kind==='flow')assert.equal(args[0],x.device);
   return x.op==='read'?'read_ok':'valid';
 });
 assert.equal(r.status,'finished');assert.equal(r.elapsed,150000);
 assert.equal(r.rows.length,300);
 assert.deepEqual(r.rows.filter(x=>x.kind==='flow'&&x.device.endsWith('-d0')).slice(0,5).map(x=>x.step),[0,1,2,3,4]);
});
test('a failed step resets that device; client failures are not valid',async()=>{
 const r=await simulate(x=>{if(x.seq===2)throw Error('no reply');return 'valid';});
 assert.equal(r.rows[2].outcome,'unconfirmed');assert.equal(r.status,'partial');
 assert.equal(r.rows.find(x=>x.previous===2).step,0);
});
test('pending requests are bounded and drained, not replayed',async()=>{
 let live=0,peak=0;
 const r=await simulate(async()=>{peak=Math.max(++live,peak);await new Promise(resolve=>setTimeout(resolve,20));live--;return 'valid';},{limit:2});
 assert.equal(peak,2);assert.equal(live,0);assert.ok(r.rows.some(x=>x.outcome==='busy'));assert.equal(r.status,'partial');
});
test('cancel, resource guard and repeated errors stop admission',async()=>{
 const a=await simulate((x,args,r)=>{r.stop=true;return 'valid';});
 assert.equal(a.rows.length,1);assert.equal(a.status,'stopped');
 const b=await simulate(()=>{throw Error('down');});assert.equal(b.rows.length,6);assert.equal(b.status,'stopped');
 const c=await simulate(()=>{}, {},()=>{throw Error('disk');});assert.equal(c.rows.length,0);assert.equal(c.status,'failed');
});
test('API preview and admission checks without a ledger',()=>{
 const routes={};
 const capture=(p,fn)=>{routes[p]=fn;};
 const router=require('./dynamic-routes');
 router.mount({get:capture,post:capture},()=>false);
 const post=(action,body)=>{
   const res={status(n){this.code=n;return this;},json(data){this.data=data;},sendStatus(n){this.code=n;}};
   routes['/dynamic-c/:action']({params:{action},body},res);
   return res;
 };
 assert.equal(post('preview',{}).data.rows.length,300);
 assert.equal(post('start',{}).code,400);
 assert.equal(post('start',{confirm:true}).code,409);
 assert.equal(post('preview',{weights:[]}).code,400);
 assert.ok(!router.busy());
});
test('gateway adapter checks commit code, treats reads separately, closes sessions',async()=>{
 const key=require.resolve('./connection'),previous=require.cache[key];
 let opens=0,closed=0;
 const proposal={getTransactionId:()=> 'tx',evaluate:async()=>[],endorse:async()=>({submit:async()=>({getStatus:async()=>({code:11,successful:false,blockNumber:17n})})})};
 const contract={newProposal:()=>proposal,evaluateTransaction:async()=>Buffer.from(JSON.stringify(demo.sites.map(s=>({...s,antennaID:s.id}))))};
 require.cache[key]={exports:{connectGateway:async()=>{opens++;return {gateway:{getNetwork:()=>({getContract:()=>contract}),close:()=>closed++},client:{close:()=>closed++}};}}};
 try{
   const client=d.gatewayClient(),row={org:1,op:'write'};
   assert.equal((await client.sites()).length,8);
   assert.equal(await client.send(row,[]),'invalid');
   assert.equal(row.code,11);assert.equal(row.block,'17');
   assert.equal(await client.send({org:1,op:'read'},[]),'read_ok');
   await client.close();assert.equal(opens,1);assert.equal(closed,2);
 }finally{if(previous)require.cache[key]=previous;else delete require.cache[key];}
});
