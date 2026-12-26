'use strict';
// Only inspect recorded transactions. No caller-supplied peer, key or query.
const exec=require('node:util').promisify(require('node:child_process').execFile);
const fs=require('node:fs');
const path=require('node:path');
const channels=[...new Set(require('./bench-catalog').allTargets().map(t=>t.channel))];
async function peer(channel,args){
 if(!channels.includes(channel))throw Error('unknown channel');
 const tls=require('./config').tlsEnabled;
 const {stdout}=await exec('docker',['exec','-e','CORE_PEER_LOCALMSPID=org1MSP','-e','CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/fabric/admin-msp','-e','CORE_PEER_ADDRESS=peer0.org1.example.com:7051','-e','CORE_PEER_TLS_ENABLED='+!!tls,'-e','CORE_PEER_TLS_ROOTCERT_FILE=/etc/hyperledger/fabric/tls/ca.crt','peer0.org1.example.com','peer',...args],{encoding:'buffer',timeout:12000,maxBuffer:32*1024*1024});
 return stdout;
}
async function height(channel){
 const bytes=await peer(channel,['channel','getinfo','-c',channel]);
 const n=JSON.parse(bytes.toString().match(/\{.*\}/)[0]).height;
 if(!Number.isSafeInteger(n)||n<1)throw Error('height unavailable');
 return n;
}
function limits(){
 try{
   const s=fs.readFileSync(path.resolve(__dirname,'../config/configtx.yaml'),'utf8');
   const match=s.match(/^\s*MaxMessageCount:\s*(\d+)/m);
   return match?Number(match[1]):null;
 }catch{return null;}
}
async function snapshot(r,when,read=height){
 const target=r.ledger??={peer:'peer0.org1.example.com',referenceMax:limits()};
 const heights=target[when]={};
 const queue=channels.slice();
 async function worker(){
   while(queue.length&&!r.stop){
     const ch=queue.shift();
     try{heights[ch]=await read(ch);}catch{heights[ch]=null;}
   }
 }
 await Promise.all([worker(),worker()]);
 target[when+'At']=new Date().toISOString();
}
// Select only length-delimited and varint fields from Fabric protobuf messages.
// This avoids returning arbitrary transaction arguments or unrelated ledger values.
function fields(b){
 const a=new Map();let p=0;
 function num(){
   let n=0;
   for(let i=0;i<10&&p<b.length;i++){
     const v=b[p++];n+=(v&127)*128**i;
     if(v<128&&Number.isSafeInteger(n))return n;
   }
   throw Error('invalid integer');
 }
 while(p<b.length){
   const tag=num(),k=Math.floor(tag/8),wire=tag%8;
   if(!k||![0,2].includes(wire))throw Error('unsupported field');
   let v=num();
   if(wire===2){if(p+v>b.length)throw Error('truncated');v=b.subarray(p,p+v);p+=v.length;}
   if(!a.has(k))a.set(k,[]);
   a.get(k).push(v);
 }
 return a;
}
const all=(b,k)=>fields(b).get(k)||[];
const get=(b,...keys)=>keys.reduce((a,k)=>all(a,k)[0]??Buffer.alloc(0),b);
const number=(b,k)=>all(b,k)[0]??0;
async function block(ch,n){
 if(!Number.isSafeInteger(n)||n<0)throw Error('invalid index');
 const b=await peer(ch,['chaincode','query','-C',ch,'-n','qscc','-c',JSON.stringify({Args:['GetBlockByNumber',ch,String(n)]}),'--raw']);
 return unpack(b,n);
}
function unpack(b,n){
 // peer query --raw can append LF. A binary payload itself may end
 // in LF, so only remove the delimiter after an invalid frame.
 try{return decodeBlock(b,n);}
 catch(err){
   if(b.at(-1)!==10)throw err;
   return decodeBlock(b.subarray(0,-1),n);
 }
}
function decodeBlock(b,n){
 if(number(get(b,1),1)!==n)throw Error('block mismatch');
 const envelopes=all(get(b,2),1);
 const codes=all(get(b,3),1)[2];
 if(!codes||codes.length!==envelopes.length)throw Error('missing validation flags');
 return {envelopes,codes,bytes:b.length};
}
function header(env){
 const h=get(env,1,1,1);
 return {channel:get(h,4).toString(),txid:get(h,5).toString()};
}
function writes(env,name){
 const out=[],versions=new Map();
 // Envelope → Payload → Transaction actions → ChaincodeActionPayload → endorsed action
 for(const action of all(get(env,1,2),1)){
   const results=get(action,2,2,1,2,1);
   for(const ns of all(results,2)){
     if(get(ns,1).toString()!==name)continue;
     const kv=get(ns,2);
     for(const read of all(kv,1)){
       const v=all(read,2)[0];
       versions.set(get(read,1).toString(),v?[number(v,1),number(v,2)]:null);
     }
     for(const write of all(kv,3)){
       const key=get(write,1).toString();
       out.push({key,deleted:!!number(write,2),data:get(write,3),version:versions.get(key)});
     }
   }
 }
 return out;
}
function view(w){
 if(w.deleted)return {deleted:true};
 const value={bytes:w.data.length,fields:{}};
 try{
   for(const [k,v] of Object.entries(JSON.parse(w.data))){
     if(/^(x|y|signal|rss|rssi|signalstrength|signalquality|bandwidth|load|energy|latency|speed|powerlevel|traffic|amount|distance|congestion|coverage|interference|snr|sinr)$/i.test(k)&&/^-?\d{1,15}(\.\d{1,15})?$/.test(String(v)))value.fields[k]=v;
     if(/^(antennaid|previousantenna|newantenna|oldantenna|connectedantenna|assignedantenna|nearestantenna)$/i.test(k)&&/^(antenna-?|A)?\d{1,4}$/i.test(String(v)))value.fields[k]=v;
   }
 }catch{}
 return value;
}
async function inspect(x,fetch=block){
 const n=Number(x.block),b=await fetch(x.channel,n);
 const i=b.envelopes.findIndex(e=>{const h=header(e);return h.txid===x.txid&&h.channel===x.channel;});
 if(i<0||b.codes[i]!==Number(x.code)||(b.codes[i]===0)!==(x.outcome==='valid'))throw Error('mismatch');
 const result={block:n,txid:x.txid,channel:x.channel,bytes:b.bytes,count:b.envelopes.length,valid:b.codes.filter(v=>v===0).length,changes:[]};
 if(b.codes[i])return result;
 const list=writes(b.envelopes[i],x.contract);
 for(const w of list.slice(0,8)){
   const entry={after:view(w),before:'unknown'};
   if(w.version===null)entry.before='absent';
   else if(w.version){
     const [bn,idx]=w.version;
     try{
       const prev=bn===n?b:await fetch(x.channel,bn);
       if(prev.codes[idx]===0&&header(prev.envelopes[idx]).channel===x.channel){
         const old=writes(prev.envelopes[idx],x.contract).find(y=>y.key===w.key);
         if(old){entry.before=view(old);entry.previousBlock=bn;entry.same=old.deleted===w.deleted&&old.data.equals(w.data);}
       }
     }catch{}
   }
   result.changes.push(entry);
 }
 result.totalWrites=list.length;
 return result;
}
let busy=false;
function mount(router,file,active){
 router.get('/dynamic-c/:id/evidence/:seq',async(req,res)=>{
   if(busy||active())return res.sendStatus(409);
   const {id,seq}=req.params;
   if(!/^[a-f0-9-]{36}$/.test(id)||!/^([0-9]{1,6}|setup|paired)$/.test(seq))return res.sendStatus(400);
   busy=true;
   try{
     const r=JSON.parse(fs.readFileSync(file(id),'utf8'));
     const x=seq==='setup'?r.policySetup:seq==='paired'?r.pairedPolicySetup:r.rows.find(a=>a.seq===Number(seq));
     if(r.id!==id||r.mode!=='fabric'||!x?.txid||x.block==null||!['valid','invalid'].includes(x.outcome))return res.sendStatus(404);
     res.set('Cache-Control','no-store').json(await inspect(x));
   }catch{res.status(502).json({error:'خواندن یا تطبیق بلوک ممکن نشد.'});}
   finally{busy=false;}
 });
}
module.exports={mount,snapshot,unpack,inspect,block,height,channels};
