'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {rows,describe,csv,purpose,verify}=require('../public/c-events');
const {CONTRACT_FN}=require('./contract-fn-map');
const x={seq:0,kind:'flow',step:4,txid:'a',contract:'LogUserAudit',channel:'auditchannel',fn:'Log',block:'42',outcome:'valid'};
const r={id:'run',mode:'live',rows:[x]};
test('Persian purpose for every contract',()=>{
 for(const contract of [...Object.keys(CONTRACT_FN),'GetPolicy'])assert.match(purpose({contract}),/[آ-ی]/,contract);
});
test('flow completion, rollover, read, skipped and uncertain cases',()=>{
 const d=(outcome,extra={})=>describe({...x,outcome,...extra},r);
 assert.match(d('valid').flow,/کامل/);
 assert.match(d('valid',{handover:true}).flow,/رومینگ/);
 assert.match(d('invalid').effect,/اعمال نشد/);
 assert.match(d('read_ok').effect,/تغییر نمی‌دهد/);
 assert.match(d('unconfirmed').effect,/مشخص نیست/);
 for(const code of ['busy','late'])assert.match(d(code).result,/ارسال نشد/);
 assert.equal(describe(x,{mode:'preview'}).status,'planned');
});
test('setup separated and CSV resists formulas',()=>{
 const list=rows({...r,policySetup:{},pairedPolicySetup:{}});
 assert.deepEqual(list.map(a=>a.kind),['setup','paired','flow']);
 assert.match(csv(r,[{...x,error:'=1,"a"'}]),/"'=1,""a"""/);
 assert.equal(r.rows.length,1);
});
test('verify block identity, validity and keep arbitrary arguments private',()=>{
 const tx={txId:'a',chaincode:x.contract,function:'Log',validation:'VALID',valid:true,args:['secret','password']};
 const check=t=>verify(x,{number:42,transactions:[{...tx,...t}]});
 assert.match(check({}),/تطبیق دارند/);
 assert.doesNotMatch(check({}),/password|secret/);
 for(const t of [{txId:'b'},{chaincode:'other'},{function:'other'},{validation:'255',valid:false}])assert.match(check(t),/ممکن نشد/);
 assert.match(check({valid:false,validation:'MVCC_READ_CONFLICT'}),/یکسان نیست/);
});
