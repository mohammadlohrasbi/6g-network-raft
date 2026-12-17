'use strict';
const path=require('path'),fs=require('fs'),crypto=require('crypto');
const exec=require('util').promisify(require('child_process').execFile);
const root=path.resolve(__dirname,'..'),cfg=path.join(root,'config');
const key='CORE_PEER_GOSSIP_REQUESTSTATEINFOINTERVAL',intervals=[4,8,12,16];
const orgs=[2,1,3,4,5,6,7,8],orderers=['orderer.example.com','orderer2.example.com','orderer3.example.com'];
const sleep=n=>new Promise(r=>setTimeout(r,n));
const assert=(v,msg)=>{if(!v)throw Error(msg);};
function peer(i){assert(orgs.includes(i),'Unknown peer');return 'peer0.org'+i+'.example.com';}
const digest=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const hashes=()=>({core:digest(path.join(cfg,'core.yaml')),compose:digest(path.join(cfg,'docker-compose.yml'))});
async function docker(args,timeout=30000){
 try{return (await exec('docker',args,{cwd:cfg,env:{...process.env,NETWORK_TLS:'true'},timeout,maxBuffer:4*1024*1024})).stdout.trim();}
 catch(e){throw Error('Docker '+args[0]+' '+(e.killed?'timeout':String(e.stderr||e.code).trim().split('\n').at(-1).slice(0,240)));}
}
const compose=['compose','-p','config','-f',path.join(cfg,'docker-compose.yml')];
function validate(i,live,svc,image){
 const n=peer(i),label=live.Config.Labels,h=live.HostConfig;
 const env=Object.fromEntries(live.Config.Env.map(k=>[k.split('=')[0],k.slice(k.indexOf('=')+1)]));
 assert(label['com.docker.compose.project']==='config'&&label['com.docker.compose.service']===n&&
   label['com.docker.compose.project.working_dir']===cfg&&live.Image===image,n+' project or image drift');
 assert(env.CORE_PEER_TLS_ENABLED==='true'&&!env.CORE_PEER_GOSSIP_PUBLISHSTATEINFOINTERVAL&&
   !svc.environment[key]&&Object.entries(svc.environment).every(([k,v])=>env[k]===String(v)),n+' environment drift');
 assert(+svc.mem_limit===h.Memory&&+svc.memswap_limit===h.MemorySwap,n+' memory drift');
 const ports=Object.entries(h.PortBindings).flatMap(([p,a])=>(a||[]).map(v=>p+':'+v.HostIp+':'+v.HostPort)).sort();
 const desired=svc.ports.map(p=>p.target+'/'+p.protocol+':'+p.host_ip+':'+p.published).sort();
 assert(ports.length===1&&ports[0].includes(':127.0.0.1:')&&ports.join()===desired.join(),n+' ports drift');
 const norm=s=>path.resolve(s);
 assert(svc.volumes.some(v=>v.type==='volume'&&v.target==='/var/hyperledger/production'&&v.source===n)&&
   svc.volumes.some(v=>v.type==='bind'&&v.target==='/etc/hyperledger/percfg/core.yaml'&&v.read_only),n+' compose mounts missing');
 for(const v of svc.volumes){
   const mount=live.Mounts.find(m=>norm(m.Destination)===norm(v.target));
   assert(mount&&mount.Type===v.type&&mount.RW===!v.read_only&&
     (v.type==='bind'?norm(mount.Source)===norm(v.source):mount.Name==='config_'+n),n+' mount drift '+v.target);
 }
 assert(live.Mounts.some(m=>m.Name==='config_'+n&&m.Destination==='/var/hyperledger/production')&&
   live.Mounts.some(m=>m.Source===path.join(cfg,'core.yaml')&&m.Destination==='/etc/hyperledger/percfg/core.yaml'),n+' ledger or core missing');
 const seconds=intervals.find(t=>(env[key]??'4s')===t+'s');
 assert(seconds&&env[key]!=='4s',n+' unexpected override');
 return seconds;
}
function cli(i,...args){
 const n=peer(i);
 return docker(['exec','-e','CORE_PEER_LOCALMSPID=org'+i+'MSP','-e','CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/fabric/admin-msp',
   '-e','CORE_PEER_ADDRESS='+n+':'+(6051+1000*i),'-e','CORE_PEER_TLS_ENABLED=true',
   '-e','CORE_PEER_TLS_ROOTCERT_FILE=/etc/hyperledger/fabric/tls/ca.crt',n,'peer','channel',...args],18000);
}
async function health(i){
 const info=await cli(i,'getinfo','-c','datachannel');
 const block=JSON.parse(info.slice(info.indexOf('{')));
 const channels=(await cli(i,'list')).split(/\s+/).filter(x=>/^[a-z0-9.-]+channel$/.test(x)).sort();
 assert(block.height>0&&channels.includes('datachannel'),'org'+i+' ledger unavailable');
 return {height:block.height,hash:block.currentBlockHash,channels};
}
async function verify(i,base){
 const now=await health(i);
 assert(now.channels.join()===base.channels.join()&&now.height>=base.height&&
   (now.height!==base.height||now.hash===base.hash),'org'+i+' ledger mismatch');
 return now;
}
function host(){
 const mem=fs.readFileSync('/proc/meminfo','utf8'),m=k=>Math.floor(+mem.match(new RegExp('^'+k+':\\s+(\\d+)','m'))[1]/1024);
 const stat=fs.statfsSync(root);
 const psi=(file,kind)=>!fs.existsSync('/proc/pressure/'+file)?null:+fs.readFileSync('/proc/pressure/'+file,'utf8').match(new RegExp('^'+kind+' avg10=([0-9.]+)','m'))[1];
 return {ram:m('MemAvailable'),swap:m('SwapFree'),swapTotal:m('SwapTotal'),disk:Math.floor(stat.bavail*stat.bsize/1048576),
  memPressure:psi('memory','full'),cpuPressure:psi('cpu','some')};
}
function guard(){
 const x=host();assert(x.disk>=1024&&x.ram>=320&&(!x.swapTotal||x.swap>=128),'کمبود دیسک، حافظه یا Swap');return x;
}
async function cluster(recover=false){
 const sha=hashes();
 const core=fs.readFileSync(path.join(cfg,'core.yaml'),'utf8');
 for(const k of ['requestStateInfoInterval','publishStateInfoInterval']){
   const found=core.split('\n').filter(l=>l.trim().startsWith(k+':'));
   assert(found.length===1&&found[0].split(':')[1].trim()==='4s',k+' must be 4s in core.yaml');
 }
 const model=JSON.parse(await docker([...compose,'config','--format','json']));
 const services=model.services;
 for(const i of orgs)assert(model.volumes?.[peer(i)]?.name==='config_'+peer(i),'Compose volume name mismatch');
 const image=await docker(['image','inspect','-f','{{.Id}}',services[peer(1)].image]);
 const nodes=JSON.parse(await docker(['inspect',...orgs.map(peer),...orderers]));
 const rows={};
 for(const [idx,i] of orgs.entries()){
   const n=nodes[idx],svc=services[peer(i)];
   for(const v of svc.volumes)if(v.type==="bind")assert(fs.existsSync(v.source),"Missing bind "+v.target);
   assert(svc.image===services[peer(1)].image,'Peer image mismatch');
   const seconds=validate(i,n,svc,image);
   assert(recover||n.State.Running&&!n.State.Restarting,peer(i)+' not running');
   rows[i]={seconds,running:n.State.Running&&!n.State.Restarting,restarts:n.RestartCount,started:n.State.StartedAt};
 }
 assert(recover||nodes.slice(8).every(x=>x.State.Running&&!x.State.Restarting),'Orderer unavailable');
 return {sha,image,rows};
}
async function count(i){
 const output=await docker(['top',peer(i),'-eo','pid,comm']);
 return output.split('\n').filter(s=>/^\s*\d+\s+chaincode\s*$/.test(s)).length;
}
async function inventory(log){
 const base=await cluster();
 for(const i of orgs){
   log('بررسی org'+i);
   const sum=await docker(['exec',peer(i),'sha256sum','/etc/hyperledger/percfg/core.yaml']);
   assert(sum.split(/\s+/)[0]===base.sha.core,'core.yaml mismatch');
   Object.assign(base.rows[i],await health(i),{count:await count(i)});
 }
 return base;
}
async function change(i,seconds,base,folder,log,restoring=false){
 assert(intervals.includes(seconds),'Invalid interval');
 const n=peer(i),before=await cluster(restoring);
 assert(before.image===base.image&&JSON.stringify(before.sha)===JSON.stringify(base.sha),'Configuration drift');
 if(before.rows[i].seconds===seconds&&before.rows[i].running){await verify(i,base.rows[i]);return;}
 if(!restoring)guard();
 const args=[...compose];
 if(seconds!==4){
   const file=path.join(folder,'org'+i+'-'+seconds+'.json');
   fs.writeFileSync(file,JSON.stringify({services:{[n]:{environment:{[key]:seconds+'s'}}}}),{mode:0o600});
   args.push('-f',file);
 }
 log('org'+i+' → '+seconds+'s');
 await docker([...args,'up','-d','--no-deps','--pull','never',n],180000);
 let last;
 for(let a=0;a<45;a++){
   await sleep(4000);
   try{
     const info=await verify(i,base.rows[i]);
     const live=await cluster(restoring);
     assert(live.rows[i].seconds===seconds&&live.rows[i].running,'Override missing');
     log('org'+i+' آماده · height '+info.height);return;
   }catch(e){last=e;}
 }
 throw last;
}
module.exports={count,peer,orgs,intervals,assert,validate,inventory,cluster,guard,host,change,verify,sleep,hashes};
