'use strict';
// Read-only offline verification. Never open a companion or a gateway.
const assert=require('node:assert/strict'),fs=require('node:fs');
const file=process.argv[2];
const prior=JSON.parse(fs.readFileSync(file,'utf8'));
assert.ok(prior.matrix&&prior.status!=='running');
const {report,stages}=require('./c-series').plan({...prior.plan,test:{...prior.plan.test,confirmFault:false}},false);
assert.equal(stages.length,208);
assert.equal(new Set(stages.map(x=>x.name+JSON.stringify(x.config))).size,208);
assert.equal(new Set(stages.map(x=>x.name)).size,16);
const configs=new Set();
for(const [i,x] of stages.entries()){
 assert.equal(x.name,prior.stages[i].name);
 assert.equal(x.name==='raft',i>=195);
 assert.equal(report.stages[i].status,'planned');
 const key=JSON.stringify(x.config);
 if(configs.has(key))continue;
 configs.add(key);
 const p=require('./dynamic-c').preview(x.config);
 assert.ok(p.rows.length&&p.rows.every(t=>t.outcome==='planned'));
}
assert.equal(configs.size,13);
console.log('PASS_PREVIEW_208 configs=13 tools=16 raft_planned=13 launched=0 prior='+prior.status);
