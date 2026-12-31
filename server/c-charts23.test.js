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
