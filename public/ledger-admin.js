'use strict';
(()=>{
const $=id=>document.getElementById(id),buttons=[...document.querySelectorAll('[data-act]')],dialog=$('confirmBox');
let timer,action,waiting=false;
const labels={idle:'شبکهٔ فعال',working:'عملیات در حال انجام است',new:'شبکهٔ تازه فعال است',returned:'شبکهٔ قبلی بازیابی شد',partial:'حذف ناقص است؛ بازگشت دیگر ممکن نیست',review:'نیاز به بررسی کنسول پیش از ادامه'};
function lock(){buttons.forEach(b=>b.disabled=true);$('reload').disabled=true}
async function request(body){
 const res=await fetch('/api/network-ops/ledger-admin',{cache:'no-store',signal:AbortSignal.timeout(15000),...(body?{method:'POST',headers:{'Content-Type':'application/json','X-Ledger-Admin':'1'},body:JSON.stringify(body)}:{})});
 const data=await res.json();if(!res.ok)throw Error(data.error||'خطای دسترسی');return data;
}
async function refresh(){
 clearTimeout(timer);lock();
 try{
 const d=await request();window.showStorage(d);waiting=d.stage==='working';
 $('baseline').textContent=d.baseline?'پایهٔ ذخیره‌شده در '+new Date(d.baseline.created).toLocaleString('fa-IR')+' · '+(d.baseline.size/1073741824).toFixed(2)+' GiB':'هنوز نقطهٔ پایه ثبت نشده است.';
 $('legacy').open=['new','returned','partial'].includes(d.stage);
 $('status').textContent=d.rewound&&d.stage==='new'?'نقطهٔ پایه بازیابی شد':labels[d.stage]||'وضعیت نامعلوم';
 $('free').textContent=(d.free/1024).toFixed(2)+' GiB';
 $('session').textContent=d.session?'شناسهٔ مجموعه '+d.session:'';
 $('message').textContent=d.failed?'عملیات کامل نشد. پیش از ادامه گزارش سرویس نگهداری را بررسی کنید.':'';
 $('note').textContent=waiting?'داشبورد ممکن است موقتاً قطع شود. این صفحه را باز نگه دارید.':d.locked?'آزمایش، استقرار یا بازیابی فعال است.':d.stage==='idle'?(d.freed!=null?'تغییر فضای آزاد پس از حذف (MiB) '+d.freed+' · ':'')+(d.free<32768?'فضای ساخت مجموعهٔ دوم کافی نیست.':'هنوز مجموعهٔ غیرفعالی برای حذف وجود ندارد.'):d.stage==='review'?'از اجرای دوباره خودداری کنید.':d.ready?'هر ۹۰ بررسی خواندن پذیرفته شده‌اند.':'حذف تا موفقیت ۹۰ بررسی خواندن شبکهٔ فعال قفل است.';
 if(d.stage==='idle'&&!d.locked){
   $('note').textContent=(d.removed?'گزارش‌های حذف‌شده '+d.removed+' · ':'')+(d.freed!=null?'تغییر فضای آزاد '+d.freed+' MiB · ':'')+(!d.baseline&&!d.ready?'ابتدا ۹۰ خواندن موفق لازم است.':d.free<Math.max(32768,Math.ceil((d.baseline?.required||0)/1048576)+2049)?'فضا برای ایجاد نسخهٔ جداگانه کافی نیست.':d.baseline?'آمادهٔ بازیابی بدون نصب قراردادها':'پیش از آزمایش، وضعیت مطلوب شبکه را ثبت کنید.');
 }
 if(d.rewound&&d.stage==='new')$('note').textContent='برابری ارتفاع و هش بلوک‌ها و شناسهٔ بسته‌ها بررسی شد. قبل از حذف، عملکرد را هم آزمایش کنید. گزارش‌های قدیمی ممکن است به تراکنش‌های خارج از دفترکل فعلی اشاره کنند.';
 if(d.stage==='review')$('note').textContent='پیش از ادامه، وضعیت گره‌ها و گزارش سرویس نگهداری در کنسول بررسی شود.';
 $('target').textContent=(d.stage==='partial'?'ادامهٔ حذف مجموعهٔ غیرفعال، تعداد باقی‌مانده '+d.remaining:d.stage==='returned'?'دفترکل‌های شبکهٔ تازه که کنار گذاشتید': 'همهٔ دفترکل‌های شبکهٔ قبلی')+' برای همیشه حذف می‌شوند. گزارش‌ها و هویت‌ها حفظ می‌شوند.';
 buttons.forEach(b=>b.disabled=!d.allowed.includes(b.dataset.act));
 }catch{$('stats').hidden=true;$('stamp').textContent='اتصال به سرور برقرار نشد';$('message').textContent=waiting?'منتظر اتصال مجدد داشبورد…':'ارتباط برقرار نشد. از طریق HTTPS وارد داشبورد شوید و وضعیت را دوباره بگیرید.'}
 finally{$('reload').disabled=false;if(waiting)timer=setTimeout(refresh,5000)}
}
buttons.forEach(b=>b.onclick=async()=>{
 lock();action=b.dataset.act;
 try{
 const d=await request({action});
 $('what').textContent=$('approve').textContent=b.textContent;
 $('approve').className=['purge','reports','older'].includes(action)?'danger':'';
 $('effect').textContent=action==='purge'?$('target').textContent+' این کار برگشت‌پذیر نیست.':b.previousElementSibling.textContent;
 if(action==='reports'||action==='older')$('effect').textContent+=' تعداد خروجی‌های اجرا '+d.count+'، حجم '+(d.bytes/1048576).toFixed(2)+' MiB';
 if(action==='rewind')$('effect').textContent+=' '+$('baseline').textContent;
 $('challenge').textContent=d.code;$('typed').value='';$('agree').checked=false;$('approve').disabled=true;dialog.showModal();
 }catch(e){await refresh();$('message').textContent=e.message}
});
$('typed').oninput=$('agree').onchange=()=>{$('approve').disabled=!$('agree').checked||$('typed').value.toUpperCase()!==$('challenge').textContent};
$('cancel').onclick=()=>dialog.close();dialog.oncancel=()=>{};dialog.onclose=()=>{if(!waiting)refresh()};
$('approve').onclick=async()=>{
 $('approve').disabled=true;waiting=true;dialog.close();$('status').textContent='در انتظار تأیید سرور…';
 try{await request({action,code:$('typed').value.toUpperCase(),confirmed:true});timer=setTimeout(refresh,900)}
 catch(e){await refresh();$('message').textContent='نتیجه را از وضعیت سرور بررسی کنید. '+e.message}
};
$('reload').onclick=refresh;refresh();
})();
