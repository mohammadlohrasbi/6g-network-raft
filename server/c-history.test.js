'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const entry=require('../public/c-history');
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'run-history-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const store=require('./c-history')(dir);
 const write=(id,r)=>fs.writeFileSync(path.join(dir,id+'.json'),JSON.stringify(r));
 return {dir,store,write};
}
test('trash and restore preserve bytes and require confirmation',t=>{
 const {store,write,dir}=setup(t),id=randomUUID(),r={id,status:'finished'};
 write(id,r);
 const req={id,ids:[id],confirm:true};
 for(const invalid of [{...req,confirm:false},{...req,id:'../invalid'},{...req,ids:[]}]){
   assert.throws(()=>store.change('trash',invalid));
 }
 assert.throws(()=>store.change('trash',req,{id}));
 store.change('trash',req);
 assert(store.lookup(store.read(),id));
 assert.throws(()=>store.change('trash',req));
 store.change('restore',req);
 assert.deepEqual(store.read(),[]);
 assert.equal(fs.readFileSync(path.join(dir,id+'.json'),'utf8'),JSON.stringify(r));
});
for(const kind of ['series','suite'])test(kind+' membership, active protection and stale confirmation',t=>{
 const {store,write,dir}=setup(t),root=randomUUID(),id=randomUUID(),old=randomUUID();
 const group={id:root,stages:kind==='series'?[{id,attempts:[old]}]:[{dynamicId:id,id:old}]};
 const run={id,[kind]:group};write(id,run);
 const manifest=path.join(dir,root+'.json.'+kind);
 fs.writeFileSync(manifest,JSON.stringify(group));
 const {ids}=entry(run),req={id,ids,confirm:true};
 assert.equal(ids.includes(old),kind==='series');
 assert.throws(()=>store.change('trash',req,{id:randomUUID(),[kind]:group}));
 assert.throws(()=>store.change('trash',{...req,ids:[id]}));
 store.change('trash',req);
 assert(store.lookup(store.read(),root));
 assert(store.lookup(store.read(),id));
 store.change('restore',{...req,id:root});
 assert.deepEqual(store.read(),[]);
 group.stages.push({id:randomUUID(),dynamicId:randomUUID()});
 fs.writeFileSync(manifest,JSON.stringify(group));
 assert.throws(()=>store.change('trash',req));
});
test('browser-only history works before the backend starts and preserves active series',async()=>{
 const id=randomUUID(),root=randomUUID(),vm=require('node:vm');
 const controls={},getElementById=k=>controls[k]??={options:[{}],replaceChildren(...items){this.options=items}};
 let saved='[]',reloads=0,active=null;
 const current=()=>({active,files:[{id,time:123}],last:id});
 const context={window:{history:{replaceState(){}},confirm:()=>true},document:{getElementById},location:{reload(){reloads++}},localStorage:{getItem:()=>saved,setItem:(k,v)=>{saved=v}},Option:function(label,value){this.value=value},run:{id},active,catalog:null,call:async suffix=>suffix?{id,series:{id:root,stages:[{id}]}}:current()};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/c-history'),'utf8'),context);
 const refresh=()=>{context.catalog=context.window.historyCatalog43(current());controls.historyManage.open=true;controls.historyManage.ontoggle()};
 refresh();
 assert.equal(controls.historyMode.value,'local');
 active=root;
 await controls.historyRemove.onclick();
 assert.equal(saved,'[]');
 active=null;
 await controls.historyRemove.onclick();
 refresh();
 assert.equal(context.catalog.files.length,0);
 assert.equal(context.catalog.last,null);
 controls.historyBin.value=root;
 await controls.historyUndo.onclick();refresh();
 assert.equal(context.catalog.files.length,1);
 assert.equal(reloads,2);
});
