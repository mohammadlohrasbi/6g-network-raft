'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../test-tools');
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function inventory(dir=root){
 const files=[];
 for(const category of ['dynamic-c','research','cellular-studies','gossip','bench-runs']){
  const folder=path.join(dir,category);
  if(!fs.existsSync(folder))continue;
  if(fs.realpathSync(folder)!==folder)throw Error('linked report folder');
  for(const name of fs.readdirSync(folder).sort()){
   const bench=category==='bench-runs',nested=bench||category==='gossip';
   const id=nested?name:name.replace(/\.json$/,'');
   if(bench?!/^[a-z0-9]{7,12}-[a-z0-9]{5}$/.test(id):!uuid.test(id))continue;
   if(!nested&&name!==id+'.json')continue;
   const target=path.join(folder,name),meta=nested?path.join(target,bench?'job.json':'run.json'):target;
   if(!fs.existsSync(meta)||fs.realpathSync(meta)!==meta||!fs.statSync(meta).isFile())continue;
   const obj=JSON.parse(fs.readFileSync(meta,'utf8'));
   if(obj.id!==id||!['finished','complete','completed','failed','partial','stopped','cancelled','interrupted','done','success','passed','error'].includes(obj.status))continue;
   let allocated=0;
   const scan=p=>{
    const f=fs.lstatSync(p);
    if(f.dev!==fs.statSync(folder).dev||f.isFile()&&f.nlink!==1)throw Error("unsafe report link");
    allocated+=f.blocks*512;
    if(f.isFile())return f.size;
    if(!f.isDirectory()||f.dev!==fs.statSync(folder).dev)throw Error('unsafe report tree');
    return fs.readdirSync(p).reduce((a,c)=>a+scan(path.join(p,c)),0);
   };
   files.push({category,name,size:scan(target),allocated,time:fs.statSync(meta).mtimeMs});
  }
 }
 return {count:files.length,bytes:files.reduce((s,f)=>s+f.size,0),hash:crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex'),files};
}
// Preserve all ties for the most recent metadata timestamp in each category.
function older(plan){
 const latest=new Map();
 for(const f of plan.files)latest.set(f.category,Math.max(latest.get(f.category)||0,f.time));
 const files=plan.files.filter(f=>f.time<latest.get(f.category));
 return {files,count:files.length,bytes:files.reduce((a,f)=>a+f.size,0),hash:'older-'+plan.hash};
}
function clean(hash,dir=root,keep=false){
 const all=inventory(dir),plan=keep?older(all):all;
 if(!plan.count||hash!==plan.hash)throw Error('report list changed');
 for(const item of plan.files)fs.rmSync(path.join(dir,item.category,item.name),{recursive:true});
 return plan.count;
}
module.exports={inventory,clean,older};
