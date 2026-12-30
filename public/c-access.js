'use strict';
const CAccess=(()=>{
 const fa=n=>n.toLocaleString('fa-IR',{maximumFractionDigits:1});
 const routeLabel={direct:'مستقیم',relay:'با حسگر',unknown:'مسیر نامشخص',sensor:'اتصال حسگر',none:'بدون تأیید سرویس'};
 const contracts={
   U:['authchannel/AuthenticateUser','datachannel/LocationBasedAssignment','datachannel/LocationBasedBandwidth','accesschannel/RegisterUser'],
   S:['authchannel/AuthenticateIoT','iotchannel/LocationBasedIoTConnection','iotchannel/LocationBasedIoTBandwidth','accesschannel/RegisterIoT']
 };
 function measure(r){
   if(!r.config.population||r.mode==='preview')return null;
   const people=new Map();
   for(const [type,n] of [['U',r.config.users],['S',r.config.iot]]){
     for(let i=1;i<=n;i++){
       const id=type+i;
       people.set('dc-'+r.id+'-'+id,{id,type,auth:false,served:false,bandwidth:false,registered:null,
         route:'none',seq:null,via:'',tx:'',attempted:false,assists:0});
     }
   }
   for(const x of r.rows){
     const p=people.get(x.device);
     if(!p||x.kind!=='flow'||x.handover)continue;
     const step=contracts[p.type].indexOf(x.channel+'/'+x.contract);
     if(step<0)continue;
     if(step===1&&x.start!=null)p.attempted=true;
     if(step===3&&x.start!=null&&p.registered===null)p.registered=false;
     if(x.outcome!=='valid')continue;
     if(step===0)p.auth=true;
     if(step===2)p.bandwidth=true;
     if(step===3)p.registered=true;
     if(step!==1)continue;
     // Only the first attempt can use the relay. Later retries go directly.
     const relay=x.relay?.used===true&&x.relay.status==='valid'&&x.attempts===1;
     const helper=relay?people.get(x.relay.sensor):null;
     if(p.type==='U'&&helper?.type==='S')helper.assists++;
     if(p.served&&p.seq>x.seq)continue;
     p.served=true;p.seq=x.seq;p.tx=x.txid||'';
     p.via=helper?.type==='S'?helper.id:'';
     p.route=p.type==='S'?'sensor':relay?'relay':
       x.relay?.status==='valid'&&!(x.attempts>1)?'unknown':'direct';
   }
   const devices=[...people.values()];
   const count=(list,k)=>list.filter(p=>p[k]).length;
   const groups=['U','S'].map(type=>{
     const list=devices.filter(p=>p.type===type);
     return {total:list.length,auth:count(list,'auth'),served:count(list,'served'),bandwidth:count(list,'bandwidth'),
       registered:list.some(p=>p.registered!==null)?count(list,'registered'):null};
   });
   const routes=['direct','relay','unknown','none'].map(key=>devices.filter(p=>p.type==='U'&&p.route===key).length);
   return {devices,groups,routes,helpers:count(devices,'assists'),served:count(devices,'served'),auth:count(devices,'auth')};
 }
 function chart(title,items,total){
   const h=64+items.length*61;
   const rows=items.map(([name,n,color],i)=>{
     const y=72+i*61,ratio=total?n/total:0;
     return '<g transform="translate(0 '+y+')"><text x="352" text-anchor="start" direction="rtl">'+name+'</text>'+
       '<text x="18" direction="ltr" fill="'+color+'" font-weight="bold">'+fa(n)+' / '+fa(total)+'   ·   '+(total?fa(ratio*100)+'٪':'—')+'</text>'+
       '<rect x="18" y="12" width="334" height="10" rx="5" fill="#e4edf2"/>'+
       '<rect x="'+(352-334*ratio)+'" y="12" width="'+334*ratio+'" height="10" rx="5" fill="'+color+'"/></g>';
   }).join('');
   return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 370 '+h+'" role="img" aria-label="'+title+'" font-family="Tahoma,Arial,sans-serif" font-size="14" fill="#183851" direction="ltr"><title>'+title+'</title><rect width="370" height="'+h+'" rx="14" fill="#f6fafc"/><text x="352" y="31" direction="rtl" text-anchor="start" font-weight="bold" font-size="16">'+title+'</text>'+rows+'</svg>';
 }
 function figures(m){
   const [direct,relay,unknown,none]=m.routes;
   const stages=m.groups.map((g,i)=>chart(i?'حسگرها':'گوشی‌ها',[
     ['احراز هویت',g.auth,'#355b9d'],[i?'اتصال معتبر':'تخصیص معتبر',g.served,'#00796c'],
     ['پهنای باند',g.bandwidth,'#7851a1']],g.total));
   return [...stages,chart('آخرین تخصیص موفق گوشی‌ها',[
     ['مستقیم از ماکروسل',direct,'#355b9d'],['با همکاری حسگر',relay,'#00796c'],
     ...(unknown?[['مسیر نامشخص',unknown,'#7851a1']]:[]),['بدون تأیید تخصیص',none,'#a44a22']],m.groups[0].total)];
 }
 function csv(m,id){
   const keys=['id','type','registered','auth','served','bandwidth','attempted','route','via','seq','tx','assists'];
   const quote=x=>'"'+String(x??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"';
   return '\uFEFF'+[['run_id',...keys],...m.devices.map(p=>[id,...keys.map(k=>p[k])])].map(row=>row.map(quote).join(',')).join('\r\n');
 }
 function show(r){
   const get=id=>document.getElementById(id),panel=get('accessC');
   const m=measure(r);panel.hidden=!m;
   if(!m)return;
   const n=m.devices.length,ratio=v=>fa(v)+' از '+fa(n);
   const [u,s]=m.groups;
   const info=r.phoneService;
   get('phoneGate').hidden=!info;
   if(info){
     const meter=get('phoneMeter');
     meter.max=u.total;meter.value=u.served;
     get('phoneScore').textContent='تخصیص معتبر گوشی‌ها · '+fa(u.served)+' از '+fa(u.total)+'  ('+fa(u.served*100/u.total)+'٪)';
     get('phonePhase').textContent=info.mainServed==null?'حداقل یک تخصیص معتبر برای هر گوشی لازم است.':
       'پایان بار اصلی '+fa(info.mainServed)+' گوشی · نوبت تکمیلی '+fa(info.extra)+' · گوشی تازه سرویس‌گرفته '+fa(u.served-info.mainServed);
     const reasons={no_turn:'نوبت نرسید',awaiting_assignment:'تخصیص انجام نشد',unconfirmed:'نتیجه نامعلوم؛ شناسهٔ تراکنش را بررسی کنید',invalid:'تراکنش نامعتبر',radio_rejected:'رد پوشش رادیویی',late:'مهلت تمام شد'};
     const limits={deadline:'پایان مهلت تکمیلی',slots:'سقف نوبت‌ها',rounds:'پایان فرصت‌های تکمیلی'};
     get('phoneMissing').textContent=info.missing?.length?
       [limits[info.limit],...info.missing.map(p=>p.id+' ('+(reasons[p.reason]||p.reason)+')')].filter(Boolean).join(' · '):
       u.served===u.total?'شرط سرویس همهٔ گوشی‌ها برقرار است.':'در انتظار تخصیص برای '+fa(u.total-u.served)+' گوشی';
   }
   get('acRate').textContent=n?fa(100*m.served/n)+'٪':'—';
   get('acCount').textContent=ratio(m.served)+' دستگاه با سرویس اولیهٔ تأییدشده';
   get('acAuth').textContent=ratio(m.auth);
   get('acMissing').textContent=fa(n-m.served);
   get('acRelay').textContent=fa(m.helpers)+' از '+fa(s.total);
   const reg=g=>g.registered===null?'سنجیده نشد':fa(g.registered)+' از '+fa(g.total);
   get('acReg').textContent='ثبت‌نام گوشی‌ · '+reg(u)+'   |   ثبت‌نام حسگر · '+reg(s);
   const plots=figures(m);
   // SVG templates contain only fixed captions and locally formatted counts.
   get('acPlots').innerHTML=plots.join('');
   function save(ext,data,mime){
     const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:mime}));
     a.download='C-access-'+r.id+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
   }
   get('acCsv').onclick=()=>save('csv',csv(m,r.id),'text/csv;charset=utf-8');
   get('acSvg').onclick=()=>{
     const charts=get('acPlots').querySelectorAll('svg');
     const height=Math.max(...Array.from(charts,x=>x.viewBox.baseVal.height));
     const parts=Array.from(charts,(x,i)=>{
       const copy=x.cloneNode(true);copy.setAttribute('x',15+i*385);copy.setAttribute('y','58');
       copy.setAttribute('width','370');copy.setAttribute('height',x.viewBox.baseVal.height);
       return new XMLSerializer().serializeToString(copy);
     });
     save('svg','<svg xmlns="http://www.w3.org/2000/svg" width="1170" height="'+(height+80)+'" viewBox="0 0 1170 '+(height+80)+'"><rect width="100%" height="100%" fill="white"/><text x="1155" y="36" direction="rtl" font-family="Tahoma,Arial,sans-serif" font-size="21" fill="#15384b">سرویس اولیهٔ تأییدشده · '+ratio(m.served)+' دستگاه</text>'+parts.join('')+'</svg>','image/svg+xml');
   };
   const filter=get('acFilter');
   if(panel.dataset.run!==r.id){filter.value='all';panel.dataset.run=r.id;}
   function table(){
     if(!get('acDetails').open)return;
     const body=get('acRows');body.replaceChildren();
     for(const p of m.devices){
       if(filter.value==='waitingPhones'?(p.type!=='U'||p.served):!['all',p.type,p.route].includes(filter.value))continue;
       const tr=body.insertRow();
       const mark=x=>x?'تأیید شد':'—';
       for(const v of [p.id,mark(p.auth),routeLabel[p.route],p.via||'—',mark(p.bandwidth),p.type==='S'?fa(p.assists):'—',p.seq==null?'—':fa(p.seq+1)])tr.insertCell().textContent=v;
     }
   }
   filter.onchange=table;get('acDetails').ontoggle=table;table();
 }
 return {measure,figures,csv,show};
})();
if(typeof module!=='undefined')module.exports=CAccess;
