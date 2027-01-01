'use strict';
const CEvents=(()=>{
 const names={
 AllocateResource:'تخصیص منبع',AssignRole:'تعیین نقش کاربر',AuthenticateIoT:'احراز هویت حسگر',AuthenticateUser:'احراز هویت کاربر',BalanceLoad:'توازن بار شبکه',ConnectIoT:'اتصال حسگر به آنتن',ConnectUser:'اتصال کاربر به آنتن',DecryptData:'رمزگشایی داده',EncryptData:'رمزگذاری داده',GetPolicy:'خواندن سیاست‌ها',
 AntennaConfig:'تنظیم آنتن',Assignment:'تخصیص آنتن به کاربر',Bandwidth:'تخصیص پهنای باند',ChannelAllocation:'تخصیص کانال رادیویی',Congestion:'بررسی ازدحام',Connection:'اتصال بر اساس موقعیت',Coverage:'ارزیابی پوشش',DynamicRouting:'مسیریابی پویا',Energy:'بررسی انرژی',Fault:'شناسایی خطا',Interference:'بررسی تداخل',IoTAuthentication:'احراز هویت حسگر',IoTBandwidth:'تخصیص پهنای باند حسگر',IoTConnection:'اتصال حسگر',IoTFault:'بررسی خطای حسگر',IoTRegistration:'ثبت حسگر',IoTResource:'تخصیص منابع حسگر',IoTRevocation:'لغو دسترسی حسگر',IoTSession:'مدیریت نشست حسگر',IoTStatus:'وضعیت حسگر',Latency:'بررسی تأخیر',NetworkHealth:'سلامت شبکه',NetworkLoad:'بار شبکه',PowerManagement:'مدیریت توان',Priority:'تعیین اولویت',QoS:'ارزیابی کیفیت سرویس',ResourceAllocation:'تخصیص منابع مکانی',Roaming:'رومینگ بین آنتن‌ها',SessionManagement:'مدیریت نشست',SignalQuality:'ارزیابی کیفیت سیگنال',SignalStrength:'ثبت قدرت سیگنال',Status:'وضعیت مکانی',Traffic:'بررسی ترافیک',UserActivity:'فعالیت کاربر',
 LogAccessAudit:'ممیزی دسترسی',LogAccessControl:'کنترل دسترسی',LogAntennaAudit:'ممیزی آنتن',LogComplianceAudit:'ممیزی انطباق',LogConnectionAudit:'ممیزی اتصال',LogFault:'خطا',LogInterference:'تداخل',LogIoTActivity:'فعالیت حسگر',LogIoTAudit:'ممیزی حسگر',LogNetworkAudit:'ممیزی شبکه',LogNetworkPerformance:'عملکرد شبکه',LogPerformance:'عملکرد',LogPerformanceAudit:'ممیزی عملکرد',LogPolicyAudit:'ممیزی سیاست',LogPolicyChange:'تغییر سیاست',LogResourceAudit:'ممیزی منابع',LogSecurityAudit:'ممیزی امنیت',LogSecurityEvent:'رخداد امنیتی',LogSession:'نشست',LogSessionAudit:'ممیزی نشست',LogTraffic:'ترافیک',LogUserActivity:'فعالیت کاربر',LogUserAudit:'ممیزی کاربر',
 ManageAntenna:'مدیریت آنتن',ManageIoTDevice:'مدیریت حسگر',ManageNetwork:'مدیریت شبکه',ManageSession:'مدیریت نشست',ManageUser:'مدیریت کاربر',MonitorInterference:'پایش تداخل',MonitorIoT:'پایش حسگر',MonitorNetwork:'پایش شبکه',MonitorResourceUsage:'پایش مصرف منابع',MonitorTraffic:'پایش ترافیک',OptimizeNetwork:'بهینه‌سازی شبکه',RegisterIoT:'ثبت حسگر',RegisterUser:'ثبت کاربر',RevokeIoT:'لغو دسترسی حسگر',RevokeUser:'لغو دسترسی کاربر',SecureCommunication:'ارتباط امن',SetPolicy:'تعریف سیاست',UpdatePolicy:'به‌روزرسانی سیاست',VerifyIdentity:'بررسی هویت'
 };
 const labels={radio_rejected:'رد پوشش رادیویی',valid:'ثبت معتبر',read_ok:'خواندن موفق',invalid:'نامعتبر',pending:'در انتظار پاسخ',unconfirmed:'بی‌تأیید',busy:'ارسال نشد · ظرفیت پر',late:'ارسال نشد · دیرکرد',planned:'فقط پیش‌نمایش'};
 const kinds={priority:'پوشش اولیه',coverage:'پوشش',weighted:'انتخاب وزنی',flow:'مسیر دستگاه',retry:'تلاش تکمیلی',setup:'آماده‌سازی دستگاه‌ها',paired:'آماده‌سازی همراه'};
 function purpose(x){
   if(x.fn==='CreateBenchmarkPolicy')return 'ایجاد سیاست آزمایشی';
   if(!x.contract)return 'نوبت بدون انتخاب قرارداد';
   const n=names[x.contract.replace(/^LocationBased/,'')];
   return n?(x.contract.startsWith('Log')?'ثبت گزارش ':'')+n:x.fn||x.contract;
 }
 function reasons(x){return (x.endorsement||[]).map(t=>[t.org,t.reason].filter(Boolean).join(' · ')).join('، ');}
 function describe(x,r){
   const status=r.mode==='preview'?'planned':x.outcome;
   const state={radio_rejected:'پیشنهاد پیش از ثبت رد شد. مسیر از ابتدا شروع می‌شود.',valid:'نوشتن معتبر در '+x.channel+(x.block!=null?' · بلوک '+x.block:''),
    read_ok:'پاسخ دریافت شد؛ خواندن دفترکل را تغییر نمی‌دهد.',
    invalid:'تغییر پیشنهادی در وضعیت دفترکل اعمال نشد.',
    pending:'نتیجه هنوز مشخص نیست.',unconfirmed:x.op==='read'?'دریافت پاسخ تأیید نشد.':'ثبت قطعی مشخص نیست؛ پیش از تکرار، شناسه را بررسی کنید.',
    busy:x.diagnostic==='device_pending'?'دستگاه مشغول بود و تراکنشی ساخته نشد.':'ظرفیت درخواست‌های هم‌زمان پر بود؛ تراکنشی ساخته نشد.',
    late:'مهلت ارسال گذشت؛ تراکنشی ساخته نشد.',planned:'هیچ درخواستی به شبکه ارسال نشده است.'}[status]||'نتیجه مشخص نیست.';
   let flow='';
   if(x.kind==='flow'){
     if(status==='valid')flow=x.handover?'رومینگ ثبت شد؛ ادامه از گام ۲':x.step===4?'ممیزی موفق؛ مسیر کامل شد':'گام '+(x.step+1)+' انجام شد؛ گام بعدی '+(x.step+2);
     if(['invalid','unconfirmed'].includes(status))flow='مولد مسیر را به گام اول برمی‌گرداند.';
   }
   const detail=x.rejectInfo?'کیفیت '+x.rejectInfo.sinrDb+' dB در '+x.rejectInfo.cell+' زیر آستانهٔ '+x.rejectInfo.thresholdDb+' dB بود. '+(x.recoveryMs!=null?'بازیابی در '+x.recoveryMs+' میلی‌ثانیه':x.error||''):({device_pending:'پاسخ درخواست قبلی همین دستگاه نرسیده بود.',global_limit:'همهٔ جایگاه‌های ارسال پر بودند.',link_deadline:'مهلت هنگام شبیه‌سازی پیوند تمام شد.',cancel_before_gateway:'پیش از ارسال به درگاه توقف انجام شد.'})[x.diagnostic]||(x.diagnostic==='policy_missing'?'سیاست اولیه پیدا نشد.':x.error||'');
   return {status,result:labels[status]||'نامشخص',purpose:purpose(x),effect:state,flow,detail,source:kinds[x.kind]||x.kind||''};
 }
 function rows(r){
   const a=[];
   if(r.policySetup)a.push({...r.policySetup,kind:'setup'});
   if(r.pairedPolicySetups)for(const tx of r.pairedPolicySetups)a.push({...tx,kind:'paired'});
   else if(r.pairedPolicySetup)a.push({...r.pairedPolicySetup,kind:'paired'});
   return a.concat(r.rows);
 }
 function csv(r,list){
   const idx=(typeof document==='undefined'?require('./c-trees'):CTrees).index(r).lookup;
   const quote=v=>'"'+String(v??'').replace(/^\s*[=+@-]/,"'$&").replace(/"/g,'""')+'"';
   const keys='turn seq relative_block observed_in_block failureStage endorsement_detail due start end ms waitMs device org nearest kind phase channel contract fn op txid block code status source purpose result effect flow detail key'.split(' ');
   if(r.config?.population)keys.push('diagnostic','distanceM','rssDbm','airStart','airMs','txMilliJ');
   return '\uFEFFrun_id,mode,'+keys.join(',')+'\r\n'+list.map(x=>{
     const y={...x,...describe(x,r),turn:x.seq==null?'':x.seq+1,relative_block:idx.get(x.seq)?.relative,observed_in_block:idx.get(x.seq)?.count,endorsement_detail:reasons(x)};
     return [r.id,r.mode,...keys.map(k=>y[k])].map(quote).join(',');
   }).join('\r\n');
 }
 function verify(x,block){
   const tx=block.transactions?.find(t=>t.txId===x.txid);
   if(String(block.number)!==String(x.block)||!tx||tx.chaincode!==x.contract||tx.function!==x.fn||
     !tx.validation||tx.validation==='255'||tx.valid!==(tx.validation==='VALID'))
     return 'تطبیق قطعی ممکن نشد. نتیجهٔ اجرا تغییر نکرد.';
   if(tx.valid!==(x.outcome==='valid'))return 'وضعیت در بلوک با گزارش یکسان نیست. شناسه را در کاوشگر بررسی کنید.';
   if(!tx.valid)return 'تراکنش در بلوک نامعتبر است. تغییر اعمال نشد. '+tx.validation;
   const field={LocationBasedSignalStrength:'قدرت سیگنال',LocationBasedSignalQuality:'کیفیت سیگنال',LocationBasedBandwidth:'پهنای باند',LocationBasedIoTBandwidth:'پهنای باند حسگر',LocationBasedTraffic:'ترافیک',LocationBasedLatency:'تأخیر',LocationBasedEnergy:'انرژی',LocationBasedNetworkLoad:'بار شبکه',LocationBasedPowerManagement:'سطح توان'}[x.contract];
   const v=tx.args?.[1];
   return 'ثبت معتبر، قرارداد و تابع با بلوک تطبیق دارند.'+(field&&/^-?\d+(\.\d+)?$/.test(v)?' ورودی '+field+' برابر '+v+' بود. این مقدار ورودی آزمون است.':'');
 }
 function evidence(item,x){
   const btn=make('button','جزئیات بلوک و تغییر وضعیت'),out=make('div',''),id=run.id,limit=run.ledger?.referenceMax;
   btn.type='button';
   btn.onclick=async()=>{
     btn.disabled=true;out.textContent='خواندن از همتای سازمان اول…';
     try{
       const res=await fetch('/api/network-ops/dynamic-c/'+encodeURIComponent(id)+'/evidence/'+(x.seq??x.kind));
       if(res.status===409){out.textContent='پس از پایان اجرای فعال دوباره بررسی کنید.';return;}
       if(!res.ok)throw Error();
       const b=await res.json();
       if(b.txid!==x.txid||String(b.block)!==String(x.block)||b.channel!==x.channel)throw Error();
       out.replaceChildren(make('p','بلوک واقعی '+b.block+' · '+b.bytes+' بایت · '+b.count+' تراکنش در کل بلوک · '+b.valid+' معتبر'));
       if(limit)out.append(make('p','نسبت تعداد به سقف مرجع محلی '+limit+' تراکنش برابر '+(100*b.count/limit).toFixed(2)+'٪ است. این نسبت ظرفیت بایتی یا تنظیم قطعی کانال نیست.'));
       if(x.outcome==='invalid'){out.append(make('p','تغییر پیشنهادی اعمال نشد.'));return;}
       const view=v=>v==='unknown'?'نامعلوم (نسخهٔ پیشین قابل استخراج نیست)':v==='absent'?'کلید وجود نداشت':v.deleted?'حذف شد':v.bytes+' بایت · '+(Object.entries(v.fields).map(([k,n])=>k+' = '+n).join('، ')||'مقدار نمایش‌پذیر ندارد');
       out.append(make('p','تعداد نوشتن‌های عمومی در این قرارداد '+b.totalWrites+' · نمایش حداکثر ۸ مورد با فیلدهای منتخب'));
       b.changes.forEach((y,i)=>{
         out.append(make('p','تغییر '+(i+1)+(y.same===true?' · مقدار یکسان':y.same===false?' · مقدار تغییر کرد':'')),
          make('p','قبل '+(y.previousBlock!=null?'(بلوک '+y.previousBlock+') ':'')+view(y.before)),make('p','بعد '+view(y.after)));
       });
     }catch{out.textContent='این بلوک در شبکهٔ فعلی قابل تطبیق نیست یا همتا پاسخ نداد.';}
     finally{btn.disabled=false;}
   };
   item.append(btn,out);
 }
 function proof(item,x){
   const button=make('button','تطبیق با بلوک'),message=make('span','');
   button.type='button';
   button.onclick=async()=>{
     button.disabled=true;message.textContent=' در حال خواندن بلوک…';
     try{
       const res=await fetch('/api/explorer/block?'+new URLSearchParams({channel:x.channel,number:x.block}));
       if(!res.ok)throw Error();
       message.textContent=' '+verify(x,await res.json());
     }catch{message.textContent=' استعلام بلوک ممکن نشد. وضعیت ثبت تغییری نکرد.';}
     finally{button.disabled=false;}
   };
   const p=make('p','');p.append(button,message);item.append(p);
 }
 if(typeof document==='undefined')return {rows,describe,csv,purpose,verify};
 const el=k=>document.getElementById('ev-'+k);
 let lookup,run,page=0,filtered=[],opened=new Set();
 const size=15;
 const make=(tag,t,cls='')=>{const n=document.createElement(tag);n.textContent=t;n.className=cls;return n;};
 function paint(){
   if(!run)return;
   const q=el('search').value.trim().toLowerCase(),f=el('filter').value;
   filtered=rows(run).filter(x=>{
     if(CTrees.device()&&x.device!==CTrees.device())return false;
     if(f&&f!==x.outcome&&!(f==='skipped'&&['late','busy'].includes(x.outcome)))return false;
     return !q||[x.device,x.org,x.nearest,x.contract,x.channel,x.fn,x.txid,x.block,x.error,...Object.values(describe(x,run))].join(' ').toLowerCase().includes(q);
   });
   if(el('order').value==='last')filtered.reverse();
   page=Math.min(page,Math.max(0,Math.ceil(filtered.length/size)-1));
   const first=page*size, slice=filtered.slice(first,first+size);
   el('count').textContent=filtered.length?(first+1)+' تا '+(first+slice.length)+' از '+filtered.length+' رویداد':'رویدادی یافت نشد';
   el('prev').disabled=!page;el('next').disabled=first+size>=filtered.length;el('csv').disabled=!filtered.length;
   const frag=document.createDocumentFragment();
   for(const x of slice){
     const d=describe(x,run),key=x.seq??x.kind;
     const item=make('details',''),head=make('summary','');
     item.open=opened.has(key);
     item.ontoggle=()=>{if(item.isConnected)item.open?opened.add(key):opened.delete(key);};
     const title=make('span',d.purpose);
     const device=x.device?(x.sensor?'حسگر ':'گوشی ')+x.device.split('-').pop():'';
     title.append(make('small',[d.source,device,x.org&&'سازمان '+x.org,x.nearest].filter(Boolean).join(' · ')));
     const time=make('span',x.seq==null?'پیش از بار':'نوبت '+(x.seq+1));
     if(x.due!=null)time.append(make('small',(x.start==null?'برنامه ':'شروع ')+((x.start??x.due)/1000).toFixed(3)+' s'));
     head.append(time,title,make('b',d.result,'ev-'+d.status),make('span',[d.effect,d.flow].filter(Boolean).join(' · ')));
     item.append(head);
     const record=lookup.get(x.seq);
     if(record&&CTrees.relative())time.append(make('small','بلوک نسبی '+record.relative));
     const lines=[['مرحلهٔ خطا',x.failureStage==='endorsement'?'اخذ تأیید همتا':null],['جزئیات تأیید',reasons(x)],['درخواست‌های دستگاه‌ها در بلوک',record?.count],['مرحلهٔ بار',x.phase],['نوبت قبلی مسیر',x.previous==null?null:x.previous+1],['زمان برنامه (ms)',x.due],['شروع (ms)',x.start],['پایان (ms)',x.end],['مسیر فراخوانی',[x.channel,x.contract,x.fn].filter(Boolean).join(' / ')],['دستگاه',x.device],['کلید آماده‌سازی',x.key],['شناسه تراکنش یا پیشنهاد',x.txid],['شماره بلوک',x.block],['کد اعتبار',x.code],['زمان پاسخ (ms)',x.ms],['انتظار ظرفیت (ms)',x.waitMs],['علت',d.detail]];
     if(x.relay){
       const z=x.relay;
       const meaning={search:'بررسی',pending:'در انتظار',valid:'ثبت معتبر',declined:'رد اقتصادی یا رادیویی',no_nearby:'حسگر متصل و آزاد در محدوده نبود',no_eligible:'نامزد مناسب نبود',invalid:'ثبت نامعتبر',lookup_failed:'خطای استعلام',unconfirmed:'ثبت نامعلوم',endorsement_error:'خطای تأیید همتا',stopped:'توقف'};
       lines.push(['واسطه‌گری',meaning[z.status]||z.status],['شناسهٔ معامله',z.dealID],['تعداد نامزد',z.candidates.length],['حسگر',z.sensor],['فاصله (متر)',z.meters],['درگاه واسط',z.cell],['تراکنش RelayFor',z.txid],['بلوک معامله در datachannel',z.block],['صرفه‌جویی گوشی (µJ)',z.savedMicroJ],['انرژی واسط (µJ)',z.sensorMicroJ],['خالص (µJ)',z.netMicroJ],['ریزاعتبار',z.paidMicro],['خطای معامله',z.error],['رسید ناقص',z.missingReceipt?'بله':null]);
       if(z.policy==='bestSignal'){
         lines.push(['آنتن مستقیم',z.directCell],['کیفیت مستقیم (dB)',z.directDb],['مسیر واسط پیشنهادی (dB)',z.routeDb],['اولین ارسال',z.used?'با حسگر':x.attempts?'مستقیم':'ارسال نشد']);
       }
       for(const c of z.candidates)lines.push([c.device.split('-').pop(),c.meters+' m · '+(c.hopDb==null?c.sinrDb+' dB':'گوشی تا حسگر '+c.hopDb+' dB'+(c.routeDb==null?'':' · حسگر تا آنتن '+c.sinrDb+' dB · مسیر '+c.routeDb+' dB'))+' · '+(c.detail||c.reason||(z.sensor===c.device?'انتخاب شد':'بررسی شد'))]);
     }
     for(const [k,v] of lines)if(v!=null&&v!==''){const p=make('p',k+' · ');const b=make('bdi',v);b.dir='auto';p.append(b);item.append(p);}
     if(run.mode!=='preview'&&['finished','partial','failed','stopped','interrupted'].includes(run.status)&&['valid','invalid'].includes(x.outcome)&&x.txid&&x.block!=null){proof(item,x);evidence(item,x);}
     frag.append(item);
   }
   el('list').replaceChildren(frag);
 }
 for(const k of ['search','filter','order'])el(k).oninput=()=>{page=0;paint();};
 el('next').onclick=()=>{page++;paint();el('count').scrollIntoView({block:'center'});};
 el('prev').onclick=()=>{page--;paint();el('count').scrollIntoView({block:'center'});};
 el('csv').onclick=()=>download('events.csv',csv(run,filtered),'text/csv;charset=utf-8');
 document.getElementById('tree-zero').onchange=()=>{CTrees.draw();paint();};
 document.getElementById('tree-device').onchange=()=>{page=0;paint();};
 return {show(r){
   if(run?.id!==r.id){opened.clear();page=0;el('search').value=el('filter').value='';}
   run=r;lookup=CTrees.show(r);document.getElementById('events').hidden=false;
   el('run').textContent=[r.mode==='preview'?'پیش‌نمایش':'ترافیک دستگاه‌ها',r.test?.name,r.id].filter(Boolean).join(' · ');
   paint();
 }};
})();
if(typeof module!=='undefined')module.exports=CEvents;
