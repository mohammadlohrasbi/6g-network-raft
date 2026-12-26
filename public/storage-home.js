'use strict';
fetch('/api/network-ops/ledger-admin',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{
 if(Number.isFinite(d?.free))document.getElementById('diskFree').textContent=(d.free/1024).toFixed(1)+' GiB آزاد';
 if(d)document.getElementById('homeState').textContent=d.stage==='working'?'عملیات نگهداری در حال اجراست':d.failed||d.stage==='review'?'نیاز به بررسی وضعیت':d.baseline?'نقطهٔ پایه ثبت شده است':'نقطهٔ پایه ثبت نشده است';
}).catch(()=>{});
