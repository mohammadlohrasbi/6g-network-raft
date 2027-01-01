'use strict';
const assert=require('node:assert/strict');
function mainPlan(prior){
 assert.ok(prior.matrix&&prior.plan.series.pilot&&prior.status==='finished'&&prior.plan.test.width===2);
 assert.deepEqual(prior.stages.map(x=>x.name),['load','reads','spread']);
 assert.ok(prior.stages.every(t=>t.status==='finished'&&t.unstarted===0));
 const {research,studies}=require('./dynamic-tests');
 const names=[...research,...studies.filter(x=>x!=='raft')];
 const body={...prior.plan,seedPolicy:true,policyMode:'independent',
   series:{levels:require('../public/c-figures').atlasPlan().levels,repeat:1,rest:15},
   test:{...prior.plan.test,names,confirmFault:false}};
 assert.equal(body.test.txNumber,10);assert.equal(body.test.repeat,1);
 assert.deepEqual(body.test.rates,[1,2]);
 const preview=require('./c-series').plan(body,false);
 assert.equal(preview.stages.length,195);
 assert.ok(preview.stages.every(t=>t.name!=='raft'));
 assert.equal(preview.stages.filter(t=>t.name==='load'&&t.pair.info.policyKeyCount===10).length,13);
 return body;
}
function verifyProbe(run){
 assert.ok(run.setupOnlyPolicy&&run.status==='finished'&&!run.stop&&!run.error);
 assert.equal(run.policyMode,'independent');
 assert.equal(run.contract,'UpdatePolicy');
 assert.equal(run.channel,'policychannel');
 assert.equal(run.txNumber,10);
 assert.deepEqual(run.rows.map(r=>r.target_tps),[1,2]);
 assert.ok(run.rows.every(r=>r.ok&&r.tool==='caliper'&&r.contract==='UpdatePolicy'&&r.policyMode==='independent'&&r.committed===10&&r.rejected===0));
 assert.deepEqual(require('./policy-keys').committed(run,{policyKey:run.policyKey,policyKeyCount:10}),run.policyKeys);
}
function probe(check){
 const api=require('./research').paired;
 const run=api.prepare({profile:'load',scope:'contract',channel:'policychannel',contract:'UpdatePolicy',repeat:1,txNumber:10,rates:[1,2]},check);
 Object.assign(run,{policyKey:'dc-'+run.id,policyMode:'independent',setupOnlyPolicy:true});
 api.launch(run).catch(e=>console.error('UpdatePolicy check failed',e.message));
 return run.id;
}
module.exports={mainPlan,verifyProbe,probe};
