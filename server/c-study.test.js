'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{compute,graph}=require('../public/c-study');
const r={config:{tps:1},elapsed:10000,planned:10,id:'a',created:'2026',status:'partial',rows:['valid','valid','read_ok','invalid','unconfirmed','busy','late'].map((outcome,i)=>({outcome,due:i*1000,...(i<5?{start:1000*i,end:1000*i+10+i,ms:10+i,waitMs:i,bytes:100,channel:'c',contract:'x',org:1,sensor:false}:{})}))};
const s=compute(r,['c/x','c/y']),m=Object.fromEntries(s.metrics.map(([k,u,v])=>[k,v]));
test('separates skipped slots, unconfirmed sends, reads, and unique successful targets',()=>{
 assert.deepEqual([m.unused,m.busy,m.late,m.sent,m.unconfirmed,m.success_sent,m.coverage],[3,1,1,5,1,60,50]);
 assert.deepEqual([m.valid_rate,m.payload,m.P50,m.P95,m.P99,m.wait_P95],[.2,.16,10,11,11,4]);
 assert.deepEqual(s.plots.cdf.data,[[10,50],[11,100]]);
 assert.equal(s.plots.device.data[1][1],null);
});
test('integrated rates match row counts',()=>{
 for(const [i,n] of [7,5,2].entries())assert.ok(Math.abs(s.plots.load.data.reduce((sum,v)=>sum+v[i+1],0)*10/30-n)<1e-8);
});
test('missing times, tied latencies, empty runs and SVG escaping',()=>{
 const b=compute({...r,rows:[{...r.rows[0],ms:null},r.rows[1],r.rows[1]]},[]);
 assert.deepEqual(b.plots.cdf.data,[[11,100]]);
 const e=compute({...r,elapsed:0,rows:[]},[]);
 assert.equal(e.metrics.find(v=>v[0]==='P95')[2],null);
 for(const a of [b,e,s])for(const p of Object.values(a.plots)){
   const svg=graph(p,{...r,id:'<script>'});assert.doesNotMatch(svg,/NaN|Infinity|<script>/);assert.match(svg,/&lt;script&gt;/);
 }
});
