'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const study=require('../public/c-study'),fig=require('../public/c-figures');
const base={kind:'flow',device:'dc-test-U1',sensor:false,outcome:'valid',channel:'datachannel',contract:'LocationBasedAssignment',attempts:1,seq:0,start:9900,end:10200,ms:300,block:4,bytes:50};
const r={id:'test',mode:'fabric',status:'finished',elapsed:20000,config:{population:{relay:true},tps:1,users:2,iot:1},planned:3,phoneService:{mainServed:1,extra:1},rows:[base,{...base,seq:1,start:14000,end:14400,ms:400,phase:'phone_service',relay:{policy:'bestSignal',status:'valid',directDb:-3,routeDb:3,used:true,sensor:'dc-test-S1',savedMicroJ:300,sensorMicroJ:100,netMicroJ:200}},{...base,device:'dc-test-U2',outcome:'unconfirmed'}]};
const s=study.compute(r,['datachannel/LocationBasedAssignment']);
test('phone service differs from target coverage and counts unique confirmed devices',()=>{
 assert.deepEqual(s.plots.served.data.at(-1),[20,1,1]);
 assert.deepEqual(s.plots.routes.data.map(row=>row[1]),[0,1,0,1]);
 assert.deepEqual(s.plots.extra.data[1],['Supplement',1,1,0]);
 assert.deepEqual(s.plots.signal.data[1].slice(1),[0,1]);
 assert.equal(s.plots.savings.data[2][1],.2);
 const m=fig.measure(r,['datachannel/LocationBasedAssignment']).values;
 assert.equal(m.servedU,50);assert.equal(m.coverage,100);assert.equal(m.relayU,100);
});
test('window timing, missing observations, tied blocks and numeric zero',()=>{
 assert.deepEqual(fig.windows(r,'activeU','p95'),[[0,10,2,null],[10,20,1,400]]);
 assert.deepEqual(fig.windows(r,'activeI','good'),[[0,10,0,0],[10,20,0,.08]]);
 assert.deepEqual(s.plots.block.data[0],['datachannel',1,2]);
 assert.equal(s.plots.latency.data[0][1],null);
 assert.equal(s.plots.payload.data[0][1],0);
 assert.equal(s.plots.cpu.data[0][1],null);
 for(const p of Object.values(s.plots))assert.doesNotMatch(study.graph(p,r),/NaN|Infinity|undefined/);
});
test('all single-run plot cells match comparison values, including gaps and ECDF thresholds',()=>{
 const targets=['datachannel/LocationBasedAssignment'];
 const a=fig.describe(r,targets),b=fig.describe({...r,id:'other',config:{...r.config,users:4}},targets);
 assert.equal(Object.keys(s.plots).length,22);
 for(const [id,p] of Object.entries(s.plots)){
   if(id==='cdf')continue;
   p.data.forEach((row,i)=>row.slice(1).forEach((v,j)=>{
     const key=['study',id,j,fig.cellKey(id,p,i)].join(':');
     assert.equal(fig.get(a.m,key),v,key);
   }));
 }
 const key='study:cdf:0:all';
 for(const [ms,expected] of [[0,null],[299,0],[300,50],[400,100]])assert.equal(fig.get(a.m,key,ms),expected);
 assert.deepEqual(fig.aggregate([a,b],a,'users',key,300).series.map(row=>row.slice(0,2)),[[2,50],[4,50]]);
 assert.equal(fig.get(a.m,'study:block:0:missing'),null);
});
test('single-run shortcut opens each corresponding topic on a comparison axis',()=>{
 const el={};
 global.Option=class{constructor(label,value){this.value=value}};
 global.document={getElementById:key=>el[key]??={parentElement:{},options:[],value:'',scrollIntoView(){},replaceChildren(...o){this.options=o;this.value=o[0]?.value||''}}};
 try{
   const e=k=>document.getElementById('cf-'+k);
   e('deadline').value='300';
   fig.show(r,{targets:['datachannel/LocationBasedAssignment'],files:[]},()=>assert.fail());
   e('axis').value='org';e('axis').onchange();
   for(const id of Object.keys(s.plots)){
     document.getElementById('cs-pick').value=id;e('mirror').onclick();
     assert.equal(e('axis').value,'users');
     assert.ok(e('topic').options.some(o=>o.value==='study:'+id));
     assert.equal(e('topic').value,'study:'+id);
     assert.doesNotMatch(e('plot').innerHTML,/NaN|Infinity|undefined/);
   }
 }finally{delete global.document;delete global.Option}
});
