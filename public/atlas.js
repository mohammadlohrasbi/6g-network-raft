'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const org = byId('atlasOrg'), channel = byId('atlasChannel'), map = document.querySelector('.streetmap');
  const fa = new Intl.NumberFormat('fa-IR');
  let organizations = [], channels = [], positions = new Map(), generation = 0;
  const schematic = [[.18,.28],[.49,.17],[.82,.22],[.36,.43],[.68,.49],[.16,.67],[.49,.78],[.82,.72]];
  async function json(url) {
    const response = await fetch(url, {cache:'no-store'});
    if (!response.ok) throw Error(String(response.status));
    return response.json();
  }
  // An invented street engraving supplies geographic context without map tiles or geolocation.
  function streets() {
    const canvas = map.querySelector('canvas'), ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = map.clientWidth, h = map.clientHeight, d = Math.min(devicePixelRatio,2);
    canvas.width=w*d; canvas.height=h*d;
    ctx.scale(w*d/800,h*d/420);
    let seed=119;
    const random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
    ctx.fillStyle='#f6f2e8'; ctx.fillRect(0,0,800,420);
    const areas=[[-60,-65,320,280,-.23],[300,-80,210,275,.36],[560,-90,330,355,-.19],[-45,235,300,300,.14],[265,238,310,260,-.34],[600,260,320,230,.21],[170,145,230,100,.03]];
    for(const [x,y,width,height,angle] of areas){
      ctx.save(); ctx.translate(x,y);ctx.rotate(angle);
      for(let row=0;row<height;row+=20){
        for(let col=0;col<width;col+=30){
          const bx=col+(Math.floor(row/20)%2)*3, by=row;
          const green=random()<.12;
          ctx.fillStyle=green?'#dde4d4':['#ece6da','#e8e2d5','#eee9dc'][Math.floor(random()*3)];
          ctx.strokeStyle=green?'#cbd5bf':'#dbd4c7';ctx.lineWidth=.75;
          ctx.fillRect(bx,by,25,15);ctx.strokeRect(bx,by,25,15);
          if(!green){ctx.strokeStyle='#f7f4ed';ctx.beginPath();ctx.moveTo(bx+9,by);ctx.lineTo(bx+9,by+15);ctx.moveTo(bx+17,by);ctx.lineTo(bx+17,by+15);ctx.stroke();}
        }
      }
      ctx.restore();
    }
    function route(coords,width,color){
      ctx.beginPath();ctx.moveTo(coords[0],coords[1]);
      for(let i=2;i<coords.length;i+=6)ctx.bezierCurveTo(...coords.slice(i,i+6));
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    const river=[-25,273,150,140,275,325,420,245,555,161,619,195,825,91];
    route(river,11,'#c0cfc8');route(river,8,'#d6e4df');
    for(const r of [[-15,65,239,185,360,71,515,175,630,254,700,250,830,278],[-15,374,175,293,266,193,454,143,580,90,711,54,835,41],[195,-10,222,100,209,230,283,303,325,348,357,369,383,442],[641,-5,542,114,607,227,566,309,552,369,509,398,498,440]]){
      route(r,5.8,'#c7bda5');route(r,3.8,'#fff9eb');
    }
  }
  function pins() {
    byId('atlasPins').replaceChildren(...organizations.map((o,i)=>{
      const xy=positions.get(Number(o.orgNumber)) || schematic[i%schematic.length];
      const p=document.createElement('button');
      p.type='button';p.className='site-pin';p.style.left=xy[0]*100+'%';p.style.top=xy[1]*100+'%';
      p.setAttribute('aria-pressed',String(String(o.orgNumber)===org.value));
      p.setAttribute('aria-label','انتخاب سازمان '+fa.format(o.orgNumber));
      const mast=document.createElement('i');mast.setAttribute('aria-hidden','true');
      const label=document.createElement('b');label.textContent='سایت '+fa.format(o.orgNumber);
      p.append(mast,label);p.onclick=()=>{org.value=String(o.orgNumber);select();};
      return p;
    }));
  }
  async function read(contract) {
    const n=++generation;
    byId('atlasRecords').hidden=true;
    byId('atlasNotice').textContent='در حال خواندن '+contract+'…';
    try {
      const query=new URLSearchParams({org:org.value,channel:channel.value,chaincode:contract});
      const data=await json('/api/assets?'+query);
      if(n!==generation)return;
      const records=data===null?[]:Array.isArray(data)?data:data.assets;
      if(!Array.isArray(records))throw Error('unexpected records');
      byId('atlasNotice').textContent=contract+' · '+fa.format(records.length)+' رکورد';
      if(records.length){byId('atlasRecords').textContent=JSON.stringify(records,null,2);byId('atlasRecords').hidden=false;}
    } catch {if(n===generation)byId('atlasNotice').textContent='خواندن از peer موفق نبود. عضویت کانال و استقرار قرارداد را بررسی کن.';}
  }
  let historyTicket=0;
  async function trend(){
    const ticket=++historyTicket, plot=byId('trendPlot'),state=byId('trendState');
    plot.replaceChildren();state.textContent='در حال دریافت نتیجه…';
    try{
      const data=await json('/api/network-ops/research?'+new URLSearchParams({channel:channel.value,contract:byId('trendContract').value}));
      if(ticket!==historyTicket)return;
      const last=data[0];
      if(!last){state.textContent='هنوز اندازه‌گیری ثبت نشده است.';return;}
      const unit=last.operation==='query'?'query/s':'TPS';
      const number=x=>Number.isFinite(x)?x.toLocaleString('fa-IR',{maximumFractionDigits:2}):'—';
      state.textContent=last.contract+' · '+new Date(last.started).toLocaleString('fa-IR')+' · '+last.tool+' · هدف '+last.tps+' TPS · '+(last.ok?'موفق':'ناقص')+' · نرخ '+number(last.rate)+' '+unit+' · رد '+number(last.rejected)+' · P95 '+number(last.p95)+' ms';
      const seen=new Set();
      const same=data.filter(v=>{
        if(!['contract','profile','operation','tool','workers','width','tps','bytes','rep'].every(k=>v[k]===last[k])||seen.has(v.id))return false;
        seen.add(v.id);return true;
      }).slice(0,8).reverse();
      const max=Math.max(1,...same.map(v=>v.rate||0));
      for(const v of same){
        const line=document.createElement('div'),bar=document.createElement('meter'),caption=document.createElement('span');
        caption.textContent=new Date(v.started).toLocaleDateString('fa-IR')+' · '+v.id.slice(0,8)+' · '+number(v.rate)+' '+unit;
        if(Number.isFinite(v.rate)){bar.max=max;bar.value=v.rate;bar.setAttribute('aria-label',caption.textContent);line.append(bar);}
        line.append(caption);plot.append(line);
      }
    }catch{if(ticket===historyTicket)state.textContent='تاریخچه در دسترس نیست.';}
  }
  byId('trendContract').onchange=trend;
  function select(){
    ++generation; pins();
    const o=organizations.find(v=>String(v.orgNumber)===org.value), c=channels.find(v=>v.channel===channel.value);
    const history=byId('trendContract');
    if(history.dataset.channel!==channel.value){
      history.dataset.channel=channel.value;history.replaceChildren(new Option('آخرین قرارداد اندازه‌گیری‌شده',''),...(c?.contracts||[]).map(t=>new Option(t.contract,t.contract)));
      if(c)trend();
    }
    byId('atlasPeer').textContent=o?.mspId||'';
    byId('atlasChoice').textContent=[o?.mspId,c?.channel].filter(Boolean).join(' / ');
    byId('atlasNotice').textContent='';byId('atlasRecords').hidden=true;
    byId('atlasContracts').replaceChildren(...(c?.contracts||[]).map(t=>{
      const row=document.createElement('tr'),name=row.insertCell(),fn=row.insertCell(),actions=row.insertCell();
      name.textContent=t.contract;fn.textContent=t.fn||'فقط خواندن';name.dir=fn.dir='auto';
      const button=document.createElement('button');button.type='button';button.disabled=!o;
      button.textContent='خواندن رکوردها';button.onclick=()=>read(t.contract);actions.append(button);
      if(!t.antennaDep){
        const link=document.createElement('a');link.href='research.html?'+new URLSearchParams({channel:c.channel,contract:t.contract,...(!t.writable?{profile:'reads'}:{})});
        link.textContent='آزمایش این قرارداد';actions.append(link);
      }
      return row;
    }));
  }
  async function initialize(){
    const [network,catalog,scenario]=await Promise.allSettled([json('/api/network/info'),json('/api/bench/catalog'),json('/api/scenario/last')]);
    organizations=network.value?.organizations||[];channels=catalog.value?.channels||[];
    const area=Number(scenario.value?.areaMeters);
    if(area>0)for(const a of scenario.value?.topology?.antennas||[]){
      if(Number.isFinite(a.x)&&Number.isFinite(a.y)&&a.x>=0&&a.y>=0&&a.x<=area&&a.y<=area)
        positions.set(Number(a.orgNum),[.08+.84*a.x/area,.08+.84*(1-a.y/area)]);
    }
    const allPositioned=organizations.length && organizations.every(o=>positions.has(Number(o.orgNumber)));
    if(!allPositioned)positions.clear();
    org.replaceChildren(...organizations.map(o=>new Option('سازمان '+fa.format(o.orgNumber),o.orgNumber)));
    channel.replaceChildren(...channels.map(c=>new Option(c.channel,c.channel)));
    if(channels.some(c=>c.channel==='datachannel'))channel.value='datachannel';
    org.disabled=!organizations.length;channel.disabled=!channels.length;
    if(organizations.length)byId('atlasOrgCount').textContent=fa.format(organizations.length);
    if(channels.length){
      const targets=channels.flatMap(c=>c.contracts);
      byId('atlasChannelCount').textContent=fa.format(channels.length);
      byId('atlasReadCount').textContent=fa.format(targets.length);
      byId('atlasWriteCount').textContent=fa.format(targets.filter(t=>t.writable).length);
    }
    byId('atlasSource').textContent=allPositioned?'موقعیت‌ها از آخرین شبیه‌سازی':'چیدمان شماتیک سازمان‌ها';
    select();
    if(!organizations.length||!channels.length)byId('atlasNotice').textContent='دریافت مشخصات شبکه یا کاتالوگ کامل نشد. اتصال داشبورد را بررسی کن.';
  }
  org.onchange=channel.onchange=select;
  streets();new ResizeObserver(streets).observe(map);initialize();
})();
