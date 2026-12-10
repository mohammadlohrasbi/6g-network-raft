'use strict';
const fs=require('fs');
const path=require('path');
const {execFileSync}=require('child_process');

// Docker's cgroup v2 counters include descendants of each named component.
// Keep kernel paths private and omit measurements if membership changes.
function observeFabric() {
  const names=Array.from({length:8},(_,i)=>'peer0.org'+(i+1)+'.example.com')
    .concat(['orderer.example.com','orderer2.example.com','orderer3.example.com']);
  try {
    const pids=execFileSync('docker',['inspect','-f','{{.State.Pid}}',...names],{encoding:'utf8',timeout:4000}).trim().split(/\s+/);
    return names.map((name,i)=>{
      const line=fs.readFileSync('/proc/'+pids[i]+'/cgroup','utf8').split('\n').find(v=>v.startsWith('0::'));
      if(!line || line==='0::/')throw Error('Container accounting unavailable');
      return {name,file:path.join('/sys/fs/cgroup',line.slice(3),'cpu.stat')};
    });
  } catch {return [];}
}
function sample(groups){
  const out={};
  for(const {name,file} of groups){
    try {
      const match=fs.readFileSync(file,'utf8').match(/^usage_usec (\d+)$/m);
      if(match)out[name]=Number(match[1]);
    } catch { /* An unavailable cgroup is missing data. */ }
  }
  return out;
}
function cost(before,after,count,prefix,expected){
  if(!count)return null;
  const names=Object.keys(before).filter(name=>name.startsWith(prefix));
  if(names.length!==expected||names.some(n=>!(after[n]>=before[n])))return null;
  return names.reduce((sum,n)=>sum+after[n]-before[n],0)/1000/count;
}
module.exports={observeFabric,sample,cost};
