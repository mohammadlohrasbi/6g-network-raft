'use strict';
const fs=require('node:fs'),path=require('node:path');
const entryFor=require('../public/c-history');
module.exports=function history(dir){
 const file=path.join(dir,'.history-trash.json');
 const read=()=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):[];
 const lookup=(list,id)=>list.find(e=>e.ids.includes(id));
 function change(action,body,current){
   const {id,ids,confirm}=body||{};
   if(confirm!==true||typeof id!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)||!Array.isArray(ids))throw Error('شناسه یا تأیید درخواست معتبر نیست.');
   const trash=read(),prior=lookup(trash,id);
   let entry;
   if(action==='restore'&&prior?.id===id)entry=prior;
   else if(action==='trash'&&!prior){
     const load=name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
     const run=load(id+'.json');
     if(run.id!==id)throw Error('شناسهٔ فایل مطابقت ندارد.');
     entryFor(run);
     for(const k of ['series','suite'])if(run[k]){
       const group=run[k].id;
       run[k]=load(group+'.json.'+k);
       if(run[k].id!==group)throw Error('گزارش مجموعه معتبر نیست.');
     }
     entry=entryFor(run);
     if(entry.ids.some(x=>lookup(trash,x)))throw Error('یک گزارش قبلاً حذف شده است.');
     entry.time=Date.now();
   }else throw Error('تاریخچه تغییر کرده است. صفحه را بازخوانی کنید.');
   if(JSON.stringify(ids)!==JSON.stringify(entry.ids))throw Error('مراحل تغییر کرده‌اند. دوباره بررسی کنید.');
   if(current&&[current.id,current.series?.id,current.suite?.id].some(x=>entry.ids.includes(x)))throw Error('سری فعال محافظت می‌شود.');
   const next=prior?trash.filter(e=>e!==prior):[entry,...trash];
   fs.writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600});
   fs.renameSync(file+'.tmp',file);
   return entry;
 }
 return {read,lookup,change};
};
