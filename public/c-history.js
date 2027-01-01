'use strict';
// A series, its previous attempts and its control record are one history entry.
function historyEntry43(r){
 const group=r.series||r.suite;
 const id=group?.id||r.id;
 const ids=new Set([id,r.id]);
 for(const t of group?.stages||[]){
   const stage=r.series?t.id:t.dynamicId;
   if(stage)ids.add(stage);
   if(r.series)for(const old of t.attempts||[])ids.add(old);
 }
 const list=[...ids].sort();
 if(!list.every(x=>typeof x==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x)))throw Error('شناسهٔ گزارش معتبر نیست.');
 return {id,ids:list,kind:r.series?'سری':r.suite?'مجموعه':'اجرا'};
}
if(typeof module!=='undefined')module.exports=historyEntry43;
else {
 const key='dynamic-c.history.trash.v1';
 const el=id=>document.getElementById(id);
 const read=()=>JSON.parse(localStorage.getItem(key)||'[]');
 const stamp=t=>new Date(t).toLocaleString('fa-IR');
 const title=e=>e.kind+' '+e.id.slice(0,8)+' · '+e.ids.length+' گزارش';
 let local=[],shared=[],available=false,raw=[],blocked=false;
 const storageError='دسترسی به حافظهٔ محلی مرورگر ممکن نیست.';
 window.historyCatalog43=data=>{
   raw=data.files;
   available=data.historyVersion===1;
   shared=data.trash||[];
   try{local=read()}catch{local=[];blocked=true}
   const hidden=new Set(local.filter(e=>!e.ids.includes(data.active)).flatMap(e=>e.ids));
   return {...data,files:raw.filter(f=>!hidden.has(f.id)),last:hidden.has(data.last)?null:data.last};
 };
 const panel=el('historyManage'),pick=el('historyPick'),mode=el('historyMode'),bin=el('historyBin'),info=el('historyInfo'),remove=el('historyRemove'),undo=el('historyUndo');
 const localOnly=()=>mode.value==='local';
 function drawHistory(){
   const recent=pick.value||el('history').value||run?.id;
   const list=localOnly()?catalog.files:raw;
   pick.replaceChildren(new Option('انتخاب گزارش قبلی',''),...list.filter(f=>f.id!==active).map(f=>new Option(f.id.slice(0,8)+' · '+stamp(f.time),f.id)));
   if(list.some(f=>f.id===recent)&&recent!==active)pick.value=recent;
   const entries=localOnly()?local:shared;
   bin.replaceChildren(...entries.map(e=>new Option(title(e)+' · '+stamp(e.time),e.id)));
   el('historyCount').textContent=entries.length+' مورد در سطل بازیافت';
   el('historyRestoreBox').hidden=!entries.length;
   info.textContent=localOnly()?(blocked?storageError:'حذف فقط در این مرورگر اعمال می‌شود.'+(available?'':' حذف مشترک پس از راه‌اندازی بعدی داشبورد فعال می‌شود.')):'تغییر تاریخچهٔ سرور برای همهٔ کاربران اعمال می‌شود.';
   remove.disabled=!pick.value||localOnly()&&blocked;
   undo.disabled=!entries.length||localOnly()&&blocked;
 }
 panel.ontoggle=()=>{
   if(!panel.open)return;
   if(typeof catalog==='undefined'||!catalog){info.textContent='پس از بارگیری تاریخچه، این بخش را دوباره باز کنید.';return}
   mode.options[0].disabled=!available;
   mode.value=available?'shared':'local';
   drawHistory();
 };
 mode.onchange=drawHistory;
 pick.onchange=()=>{remove.disabled=!pick.value||localOnly()&&blocked};
 async function change(restore){
   const browser=localOnly(),id=restore?bin.value:pick.value;
   if(!id)return;
   for(const e of [remove,undo,mode,pick,bin])e.disabled=true;
   try{
     const fresh=await call();
     let entry;
     if(restore)entry=(browser?read():fresh.trash||[]).find(e=>e.id===id);
     else{
       const r=await call('/'+encodeURIComponent(id));
       if(r.id!==id)throw Error('این گزارش مربوط به سری فعال است.');
       entry=historyEntry43(r);
     }
     if(!entry||(!restore&&entry.ids.includes(fresh.active)))throw Error('اجرای فعال و همهٔ مراحل آن محافظت می‌شوند یا فهرست تغییر کرده است.');
     if(!restore&&!fresh.files.some(f=>f.id===id))throw Error('گزارش در تاریخچه موجود نیست.');
     const text=(restore?'بازگردانی ':'انتقال به سطل بازیافت · ')+title(entry)+'\n'+entry.id+'\n'+(browser?'فقط همین مرورگر':'تمام کاربران این داشبورد')+'\n'+(entry.ids.length>1?'تمام مراحل و تلاش‌های قبلی این مجموعه با هم جابه‌جا می‌شوند.\n':'')+'فایل‌های اصلی و دفترکل باقی می‌مانند. ادامه می‌دهید؟';
     if(!window.confirm(text))return;
     if(browser){
       const items=read().filter(e=>e.id!==entry.id);
       if(!restore)items.unshift({...entry,time:Date.now()});
       localStorage.setItem(key,JSON.stringify(items));
     }else await call('/history/'+(restore?'restore':'trash'),{id,ids:entry.ids,confirm:true});
     window.history.replaceState(null,'',location.pathname+'?v=43#results');
     location.reload();
   }catch(e){info.textContent=e.message}
   finally{
     for(const e of [mode,pick,bin])e.disabled=false;
     remove.disabled=!pick.value;undo.disabled=!bin.value;
   }
 }
 remove.onclick=()=>change(false);
 undo.onclick=()=>change(true);
}
