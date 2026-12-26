'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {inventory,clean}=require('./ledger-reports');
const id='4527adca-d06e-4537-bc13-ab324ee21ef1';
function fixture(t){
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'report-fixture-')));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const put=(name,data)=>{const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(data));return file};
 const out={id,status:'finished'};
 put('bench-runs/mxerq3t2-dyr2a/job.json',{...out,id:'mxerq3t2-dyr2a'});
 put('gossip/'+id+'/run.json',out);
 for(const d of ['research','dynamic-c','cellular-studies'])put(d+'/'+id+'.json',out);
 return {dir,put,out};
}
test('remove only five recognized report types, preserve deployment, pending jobs and unrelated files',t=>{
 const {dir,put,out}=fixture(t);
 const other=id.replace(/^4/,'5');
 const safe=[put('network-checks/latest.json',out),put('dynamic-c/'+other+'.json',{id:other,status:'running'}),put('gossip/pending.json',out),put('research/readme.json',out),put('research/'+other+'.json',out)];
 const data=inventory(dir);assert.equal(data.count,5);assert.ok(data.bytes>0);
 assert.equal(clean(data.hash,dir),5);assert.ok(safe.every(p=>fs.existsSync(p)));assert.equal(inventory(dir).count,0);
});
test('refuse changes after confirmation and exclude symlinks',t=>{
 const {dir,put,out}=fixture(t),key=inventory(dir).hash;
 const f=put('dynamic-c/'+id+'.json',{...out,added:true});
 assert.throws(()=>clean(key,dir));assert.equal(inventory(dir).count,5);
 fs.symlinkSync(f,path.join(dir,'gossip',id,'alias'));
 assert.throws(()=>inventory(dir));assert.ok(fs.existsSync(f));
});
