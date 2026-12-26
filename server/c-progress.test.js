const test=require('node:test'),a=require('node:assert/strict');
const progress=require(require('fs').existsSync(__dirname+'/c-progress.js')?'./c-progress':'../public/c-progress');
const targets=Array.from({length:90},(_,i)=>'c/'+i);
const rows=Array.from({length:445},(_,i)=>({channel:'c',contract:String(i%90),outcome:i<2?'read_ok':'valid',...(i>=90&&i<150?{kind:'flow',device:i,step:4}:{})}));
const r={rows,planned:900,status:'finished',config:{finishFlows:true,users:40,iot:20},test:{expectedRows:2,completeRows:2,status:'finished'}};
test('445 of 900 slots with all objectives complete',()=>{
 const m=progress(r,targets);a.equal(m.goal,100);a.equal(m.capacity.toFixed(2),'49.44');a.match(m.capacityNote,/455/);
});
test('partial run, repeated targets and handovers',()=>{
 const m=progress({...r,rows:rows.slice(0,41)},targets);a.ok(m.goal<50);
 a.ok(progress({...r,rows:rows.map(x=>({...x,handover:true}))},targets).goal<100);
 a.ok(progress({...r,test:{expectedRows:2,completeRows:1}},targets).goal<100);
});
test('standalone, skipped slot, preview and eco retries',()=>{
 const solo={config:{},rows:[rows[0],{outcome:'busy'}],planned:2};
 a.equal(progress(solo,targets).goal,50);a.equal(progress(solo,targets).capacity,100);
 a.equal(progress({...solo,mode:'preview'},targets).goal,null);
 a.equal(progress({...solo,config:{eco:true},rows:[rows[0],{phase:'retry'}]},targets).capacity,50);
});
