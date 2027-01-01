'use strict';
const pairedUI=(()=>{
 const el=id=>document.getElementById(id);
 const groups=[
 ['کالیپر و مقایسه',{load:'منحنی بار و تأخیر',payload:'اندازهٔ آرگومان',reads:'خواندن',workers:'تعداد کارگر',tools:'کالیپر در برابر تیپ',parallel:'اجرای موازی'}],
 ['Tape',{blocks:'بار و بلوک',tapeBurst:'اندازهٔ جهش',tapeConnections:'تعداد اتصال',tapeClients:'کلاینت در هر اتصال'}],
 ['مطالعات شبکه',{freshness:'تازگی هنگام جابه‌جایی',spread:'انتشار بین همتاها',hotspot:'تمرکز روی آنتن',interference:'تداخل کانال‌ها',growth:'رشد دفترکل',raft:'قطع موقت Orderer'}]
 ];
 const titles=Object.assign({},...groups.map(g=>g[1]));
 const picker=el('pairName'),box=el('pairFields');
 let targets,inputs;
 function init(data){
   targets=data;suiteUI.init(groups,titles);
   for(const [title,items] of groups){
     const g=document.createElement('optgroup');g.label=title;
     for(const [k,v] of Object.entries(items))g.append(new Option(v,k));
     picker.append(g);
   }
   picker.onchange=configure;configure();
 }
 function configure(){
   const name=picker.value;
   inputs={};box.replaceChildren();
   el('suiteSetup').hidden=name!=='suite';
   el('fault').hidden=name!=='raft'&&!(name==='suite'&&suiteUI.names().includes('raft'));el('faultCheck').checked=false;
   el('pairHint').textContent=!name?'':name in groups[2][1]?'مطالعهٔ شبکه هم‌زمان با جریان دستگاه‌ها اجرا می‌شود.':'نرخ ابزار جدا از نرخ دستگاه‌هاست. هر دو جریان هم‌زمان شروع می‌شوند.';
   if(!name)return;
   function add(k,title,v,min,max){
     const label=document.createElement('label');label.textContent=title;
     const choices=Array.isArray(v),x=document.createElement(choices?'select':'input');
     if(choices)for(const [key,t] of v)x.add(new Option(t,key));
     else{
       x.dir='ltr';x.type=typeof v==='number'?'number':'text';x.value=v;
       if(min!=null){x.min=min;x.max=max;}
     }
     x.required=k!=='fixed_bytes';x.id='pair_'+k;
     inputs[k]=x;label.append(x);box.append(label);return x;
   }
   if(name==='suite'){
     el('pairHint').textContent='در هر مرحله یک آزمون با بار متحرک کل شبکه اجرا می‌شود. تنظیمات زیر برای آزمون‌های مرتبط مشترک‌اند. قبل از شروع، تعداد درخواست‌ها را در پیش‌نمایش ببینید.';

     suiteUI.settings(add);return;
   }

   if(name in groups[2][1]){
     if(name==='raft')add('role','نقش گره',[['follower','پیرو'],['leader','رهبر']]);
     else add('count','تعداد در هر مرحله',10,10,100);
     if(!['spread','raft'].includes(name))add('tps','نرخ مطالعه (TPS)',1,1,20);
     if(name==='freshness')add('deadline_ms','مهلت (ms)',1000,1,60000);
     return;
   }
   if(name!=='parallel'){
     const scope=add('scope','دامنه',[['contract','یک قرارداد'],['network','کل شبکه']]);
     const list=name==='reads'?targets.targets:targets.writable;
     const target=add('target','کانال / قرارداد',list.map(t=>[t,t]));
     if(list.includes('datachannel/LocationBasedSignalStrength'))target.value='datachannel/LocationBasedSignalStrength';
     target.dir='ltr';target.parentNode.style.gridColumn='1 / -1';
     scope.onchange=()=>{target.disabled=target.parentNode.hidden=scope.value==='network';};
   }
   add('repeat','تکرار هر شرط',1,1,10);add('txNumber','تراکنش هر اجرا',10,10,2000);
   if(['load','reads','blocks'].includes(name))add('rates','سطوح بار با ویرگول','1,2');
   if(['load','blocks'].includes(name)){
     const unit=add('rate_unit','واحد بار',[['tps','TPS'],['kbps','kb/s']]);
     const bytes=add('record_bytes','بایت اسمی',128,1,1048576);
     unit.onchange=()=>{bytes.disabled=bytes.parentNode.hidden=unit.value!=='kbps';};unit.onchange();
   }
   if(name==='load'){
     const fixed=add('fixed_bytes','بایت ثابت (اختیاری)',128,128,4096);fixed.value='';fixed.placeholder='طبیعی';
   }
   if(name==='payload'){add('sizes','اندازه‌ها (بایت)','128,256');add('fixed_tps','TPS ثابت',1,1,5000);}
   if(name.startsWith('tape')){add('tape_rate','TPS تیپ',1,1,100);add('tape_levels','سطوح با ویرگول','1,2');}
   add('deadline_ms','مهلت (ms)',1000,1,60000);
   add('reports_per_second','رکورد هر کاربر بر ثانیه',1,0.01,1000000).step='any';
 }
 function values(){
   if(!picker.value)return null;
   const test={name:picker.value,cycles:1,scope:'network'};
   for(const [k,x] of Object.entries(inputs)){
     if(x.disabled||x.value==='')continue;
     if(k==='target')[test.channel,test.contract]=x.value.split('/');
     else if(x.type==='text')test[k]=x.value.split(/[,،]/).map(Number);
     else test[k]=x.type==='number'?Number(x.value):x.value;
   }
   if(test.name==='suite'){test.names=suiteUI.names();test.width=+test.width;}
   if(test.name==='raft'||test.names?.includes('raft'))test.confirmFault=el('faultCheck').checked;
   return test;
 }
 function show(r){
   const t=r.test,p=el('pairResult');p.replaceChildren();p.hidden=!t&&!r.suite;
   if(r.suite)suiteUI.report(r,p);
   if(!t)return;
   function line(tag,s){const x=document.createElement(tag);x.textContent=s;p.append(x);return x;}
   line('h2','آزمون همراه · '+titles[t.name]);
   line('p',(t.follow?'تولید تا پایان ابزار · سقف ایمنی '+Math.floor(t.maxSeconds)+' ثانیه · ':'سقف '+t.cycles+' چرخه · '+t.maxSeconds+' ثانیهٔ اسمی · '+(t.timeLimit?'مهلت '+t.timeLimit+' ثانیه · ':''))+(t.requests?
     t.targets+' هدف × '+t.conditions.length+' شرط × '+t.repeat+' تکرار × '+t.txNumber+' درخواست = '+t.requests:
     t.role||t.count+' نمونه در مرحله'));
   if(t.quality){
     const q=t.quality;
     line('p','اجرای ابزار '+q.executed+' از '+q.expected+' ردیف · موفق '+q.success+' · رد '+q.rejected+' · نرخ موفقیت در نتایج دارای شمارش کامل '+(q.successPct==null?'—':q.successPct+'٪'));
   }else if(t.expectedRows)line('p','ردیف‌های مورد انتظار '+t.expectedRows+(t.completeRows==null?'':' · کامل '+t.completeRows+' · ناقص '+t.incompleteRows+' · بدون نتیجه تا این لحظه '+t.remainingRows));
   if(t.nominalSeconds){
     const note=line('p','زمان اسمی ارسال بار همراه '+t.nominalSeconds+' ثانیه، بدون راه‌اندازی و انتظار پاسخ. '+(t.nominalSeconds>=(t.follow?t.maxSeconds:(t.timeLimit??t.maxSeconds))?'سقف زمان کوتاه است. نرخ دستگاه یا حجم آزمون را کاهش دهید.':'برای اجرای کامل زمان اضافه در نظر بگیرید.'));
     if(t.nominalSeconds>=(t.follow?t.maxSeconds:(t.timeLimit??t.maxSeconds)))note.style.color='#ad3400';
   }
   if(t.scope==='contract')line('p',t.channel+' / '+t.contract).dir='ltr';
   if(t.conditions)line('small',t.conditions.map(c=>[c.tool,c.tps+' TPS',c.workers&&'W'+c.workers,c.argBytes&&c.argBytes+' B',c.width&&'×'+c.width,c.burst&&'B'+c.burst+' C'+c.connections+' U'+c.clientsPerConn].filter(Boolean).join(' ')).join('  |  ')).dir='ltr';
   if(t.minPreparation)line('p','حداقل '+t.minPreparation+' نوبت آماده‌سازی · زودترین شروع نظری ابزار در ثانیهٔ '+t.earliestSeconds+' · تأخیر پاسخ و رومینگ می‌تواند شروع را عقب بیندازد.');
   if(!t.id){line('p',r.mode==='preview'?'فقط طرح آزمون · نمودار زیر مربوط به یک چرخهٔ دستگاه‌ها است.':t.status==='not_started'?'آزمون همراه شروع نشد. علت را در نتایج ببینید.':'آزمون همراه هنوز شروع نشده است.');return;}
   if(r.execution){
     const e=r.execution;
     line('p','درخواست‌های دستگاه‌ها · '+e.deviceSuccess+' موفق از '+e.deviceTotal+' ارسال · '+(e.devicePct==null?'—':e.devicePct+'٪'));
     if(e.issues.length)line('p',e.issues.join(' · '));
   }
   line('p',[t.status,t.rows+' ردیف',t.started,t.id,t.error].filter(Boolean).join(' · '));
   const a=line('div','');a.className='row';
   const research=t.type==='research';
   function link(title,url){const x=document.createElement('a');x.href=url;x.textContent=title;a.append(x);}
   link('نمودار و تحلیل آزمون','research.html?paired='+encodeURIComponent(t.id)+(research?'#results':'#cellular'));
   const formats={csv:'نمونه‌ها',json:'JSON آزمون'};
   if(!research)formats['summary.csv']='خلاصه';
   if(research&&t.conditions.some(c=>c.tool==='caliper'))formats['transactions.csv']='زمان و بایت';
   if(research&&t.name!=='reads')formats['network.csv']='نرخ شبکه';
   for(const [k,v] of Object.entries(formats))link(v,'/api/network-ops/'+t.type+'/'+encodeURIComponent(t.id)+'/'+k);
   line('small','خروجی‌های بخش بعد فقط برای ترافیک دستگاه‌ها هستند. توقف را از همین صفحه انجام دهید.');
 }
 return {init,values,show,width:n=>{inputs.width.value=String(n)}};
})();
