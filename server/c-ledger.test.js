'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ledger=require('./c-ledger'),tree=require('../public/c-trees'),events=require('../public/c-events');
const row={channel:'datachannel',contract:'LogTraffic',seq:0,block:'100',txid:'t',outcome:'valid',code:0,device:'d1'};
test('relative channel slots exclude preparation, retain duplicates and real block zero',()=>{
 const r={policySetup:{...row,block:'71'},rows:[row,{...row,block:'0',channel:'abc',seq:1},{...row,block:'98',seq:2},{...row,seq:3},{seq:4,outcome:'read_ok'}]};
 const idx=tree.index(r);
 assert.deepEqual([...idx.lookup.values()].map(x=>x.relative).sort(),[0,0,1,1]);
 assert.equal(idx.lookup.get(0).count,2);assert.equal(idx.devices.get('d1'),4);
 assert.ok(events.csv(r,[row]).split('\n')[1].includes('"1","0","1","2"'));
});
test('height sampling preserves missing values',async()=>{
 const r={};await ledger.snapshot(r,'before',async c=>{if(c==='datachannel')throw Error();return 8;});
 assert.equal(Object.keys(r.ledger.before).length,20);assert.equal(r.ledger.before.datachannel,null);assert.equal(r.ledger.before.authchannel,8);
});
const join=(...a)=>Buffer.concat(a);
const n=i=>Buffer.from(i<128?[i]:[(i%128)+128,i>>7]);
const f=(i,x)=>typeof x==='number'?join(n(i*8),n(x)):join(n(i*8+2),n(Buffer.byteLength(x)),Buffer.from(x));
function env(data,old=false){
 const kv=join(old?f(1,join(f(1,'k'),f(2,f(1,99)))):Buffer.alloc(0),f(3,join(f(1,'k'),f(3,JSON.stringify({traffic:data,token:'secret'})))));
 const ns=f(2,join(f(1,row.contract),f(2,kv)));
 const action=f(2,f(2,f(1,f(2,f(1,ns)))));
 return f(1,join(f(1,f(1,join(f(4,row.channel),f(5,'t')))),f(2,f(1,action))));
}
function pack(i,code=0){
 return ledger.unpack(join(f(1,f(1,i)),f(2,f(1,env(i,i===100))),f(3,join(f(1,''),f(1,''),f(1,Buffer.from([code]))))),i);
}
test('match versioned public write without disclosing secret fields',async()=>{
 const b=await ledger.inspect(row,async(c,i)=>pack(i));
 assert.equal(b.count,1);assert.equal(b.changes[0].before.fields.traffic,99);
 assert.equal(b.changes[0].after.fields.traffic,100);assert.equal(b.changes[0].same,false);
 assert.ok(!JSON.stringify(b).includes('secret'));
 await assert.rejects(ledger.inspect({...row,txid:'other'},async()=>pack(100)));
 const bad=await ledger.inspect({...row,code:11,outcome:'invalid'},async()=>pack(100,11));
 assert.deepEqual(bad.changes,[]);
});
test('CLI newline is distinct from a binary trailing LF',()=>{
 const raw=join(f(1,f(1,100)),f(2,f(1,env(100))),f(3,join(f(1,''),f(1,''),f(1,Buffer.from([10])))));
 for(const b of [raw,join(raw,Buffer.from([10]))]){
  const out=ledger.unpack(b,100);
  assert.equal(out.bytes,raw.length);assert.equal(out.codes[0],10);
 }
 assert.throws(()=>ledger.unpack(raw.subarray(0,-1),100));
});
