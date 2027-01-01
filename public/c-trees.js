'use strict';
const CTrees=(()=>{
 const known=x=>x.block!=null&&x.block!==''&&Number.isSafeInteger(+x.block)&&['valid','invalid'].includes(x.outcome);
 function index(r){
   const channels=new Map(),devices=new Map(),lookup=new Map();
   for(const ch of Object.keys(r.ledger?.before||{}))channels.set(ch,new Map());
   for(const x of r.rows){
     if(x.device)devices.set(x.device,(devices.get(x.device)||0)+1);
     if(!x.channel)continue;
     if(!channels.has(x.channel))channels.set(x.channel,new Map());
     if(!known(x))continue;
     const blocks=channels.get(x.channel),n=Number(x.block);
     if(!blocks.has(n))blocks.set(n,[]);
     blocks.get(n).push(x);
   }
   for(const [channel,map] of channels){
     const ordered=new Map([...map.entries()].sort((a,b)=>a[0]-b[0]));
     channels.set(channel,ordered);
     let i=0;
     for(const [block,events] of ordered){
       for(const x of events)lookup.set(x.seq,{relative:i,count:events.length,block});
       i++;
     }
   }
   return {channels,devices,lookup};
 }
 if(typeof document==='undefined')return {index};
 const el=k=>document.getElementById('tree-'+k);
 let r,data,page=0;
 const size=5;
 const colors=['#08796d','#3858b0','#8752ac','#ad591e','#136c93'];
 function options(k,entries){
   const e=el(k),old=e.value;
   e.replaceChildren(...entries.map(([v,t])=>new Option(t,v)));
   if(entries.some(([v])=>String(v)===old))e.value=old;
 }
 function svg(k,w,h,label){
   const s=el(k),ns='http://www.w3.org/2000/svg';
   s.replaceChildren();s.setAttribute('viewBox','0 0 '+w+' '+h);s.setAttribute('aria-label',label);
   function add(tag,attrs,text){
     const node=document.createElementNS(ns,tag);
     for(const [a,v] of Object.entries(attrs))node.setAttribute(a,v);
     if(text!=null)node.textContent=text;
     s.append(node);return node;
   }
   add('rect',{width:w,height:h,fill:'#f4f8fc',rx:18});
   function box(x,y,b,title,sub,col,dark=false){
     add('rect',{x:x-b/2,y,width:b,height:67,rx:13,fill:dark?col:'#fff',stroke:col,'stroke-width':1.3});
     for(const [t,dy,fill,weight] of [[title,26,dark?'white':col,700],[sub,49,dark?'#def8ff':'#304865',400]]){
       const node=add('text',{x,y:y+dy,'font-family':'Tahoma,Arial,sans-serif','font-size':14,'font-weight':weight,fill,'text-anchor':'middle',direction:/[آ-ی]/.test(t)?'rtl':'ltr'},t);
       if(t.length*8>b-12){node.setAttribute('textLength',b-18);node.setAttribute('lengthAdjust','spacingAndGlyphs');}
     }
   }
   function line(x,y,u,v,color){
     const mid=(v+y)/2;
     add('path',{d:'M'+x+' '+y+' C '+x+' '+mid+' '+u+' '+mid+' '+u+' '+(v-6),fill:'none',stroke:color,'stroke-width':2});
     add('path',{d:'M'+(u-4)+' '+(v-7)+'h8l-4 7z',fill:color});
   }
   return {line,box};
 }
 const number=(i,b)=>el('zero').checked?'نسبی '+i+'  ·  واقعی '+b:'بلوک واقعی '+b;
 function draw(){
   const items=[...data.channels],pages=Math.ceil(items.length/size);
   page=Math.max(0,Math.min(page,pages-1));
   const list=items.slice(page*size,page*size+size);
   el('back').disabled=page===0;el('more').disabled=page+1>=pages;
   el('page').textContent=pages?'صفحهٔ '+(page+1)+' از '+pages:'کانالی ثبت نشده';
   const w=Math.max(510,list.length*205),{box,line}=svg('net',w,528,'شبکه، کانال‌ها و سه بلوک اول مشاهده‌شده در هر کانال');
   box(w/2,15,290,'شبکهٔ پویای 6G',items.length+' کانال در گزارش · '+r.id.slice(0,8),'#102f49',true);
   list.forEach(([ch,blocks],i)=>{
     const x=w-(i+.5)*w/list.length,col=colors[i];
     line(w/2,82,x,135,col);box(x,135,192,ch,blocks.size+' بلوک مشاهده‌شده',col,true);
     [...blocks].slice(0,3).forEach(([b,rows],j)=>{
       const y=242+97*j;
       line(x,y-(j?30:40),x,y,col);
       box(x,y,190,number(j,b),rows.length+' درخواست · نوبت '+(rows[0].seq+1),col);
     });
   });
   pick();
 }
 function pick(){
   const ch=el('channel').value,blocks=data.channels.get(ch)||new Map();
   options('block',[...blocks].map(([b,rows],i)=>[b,number(i,b)+' · '+rows.length+' درخواست']));
   el('one').hidden=el('block').disabled=el('saveOne').disabled=!blocks.size;
   el('no').hidden=!!blocks.size;
   if(blocks.size)detail();
 }
 function detail(){
   const ch=el('channel').value,b=+el('block').value,rows=data.channels.get(ch)?.get(b);
   if(!rows)return;
   const w=Math.max(610,Math.min(rows.length,4)*238),h=325+Math.ceil(rows.length/4)*102;
   const {line,box}=svg('one',w,h,'تراکنش‌های مشاهده‌شده در بلوک '+b+' از '+ch);
   const i=data.lookup.get(rows[0].seq).relative;
   box(w/2,14,325,ch,number(i,b),'#10364f',true);
   line(w/2,81,w/2,125,'#52658a');
   box(w/2,125,300,'ثبت در دفترکل کانال',rows.length+' درخواست دستگاه‌ها · '+rows.filter(x=>x.outcome==='valid').length+' معتبر','#08796d',true);
   rows.forEach((x,j)=>{
     const col=x.outcome==='valid'?'#08796d':'#ae3c32',n=Math.min(rows.length,4);
     const x0=w-(j%n+.5)*w/n,y=240+102*Math.floor(j/4);
     line(Math.floor(j/4)?x0:w/2,j<4?192:y-35,x0,y,col);
     box(x0,y,w/n-18,'نوبت '+(x.seq+1)+' · '+(x.outcome==='valid'?'معتبر':'نامعتبر'),x.contract,col);
   });
   box(w/2,h-77,380,'اعضای بلوک · ترتیب زمانی از روی نوبت','فقط تراکنش‌های همین اجرا نمایش داده شده‌اند.','#425575');
 }
 function save(k){
   const a=document.createElement('a'),node=el(k).cloneNode(true);
   node.setAttribute('width',node.viewBox.baseVal.width);node.setAttribute('height',node.viewBox.baseVal.height);
   a.href=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(node)],{type:'image/svg+xml'}));
   a.download='C-'+r.id+'-'+(k==='net'?'channels-'+(page+1):el('channel').value+'-'+el('block').value)+'.svg';
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 }
 el('saveNet').onclick=()=>save('net');el('saveOne').onclick=()=>save('one');
 el('back').onclick=()=>{page--;draw();};el('more').onclick=()=>{page++;draw();};
 el('channel').onchange=pick;el('block').onchange=detail;
 function show(run){
   const same=r?.id===run.id;
   if(!same){page=0;el('device').value='';el('channel').value='';el('block').value='';}
   r=run;data=index(r);
   const t=el('heights');t.replaceChildren();
   for(const [ch,blocks] of data.channels){
     const a=r.ledger?.before?.[ch],b=r.ledger?.after?.[ch];
     const tr=document.createElement('tr');
     for(const v of [ch,a,b,a!=null&&b!=null&&b>=a?b-a:null,blocks.size,blocks.keys().next().value,[...blocks.keys()].at(-1)]){
       const td=document.createElement('td');td.textContent=v??'—';tr.append(td);
     }
     t.append(tr);
   }
   options('channel',[...data.channels.keys()].map(k=>[k,k]));
   options('device',[['','همهٔ دستگاه‌ها'],...[...data.devices].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true})).map(([k,v])=>[k,k.split('-').pop()+' · '+v+' رویداد'])]);
   el('body').hidden=r.mode==='preview';
   if(!el('body').hidden)draw();
   return data.lookup;
 }
 return {show,relative:()=>el('zero').checked,draw,device:()=>el('device').value};
})();
if(typeof module!=='undefined')module.exports=CTrees;
