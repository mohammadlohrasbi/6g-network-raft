'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {CHANNEL_CHAINCODE_MAP} = require('./bench-catalog');
const targets = new Set(Object.entries(CHANNEL_CHAINCODE_MAP)
  .flatMap(([ch, contracts]) => contracts.map(cc => ch + ',' + cc + ',PASS')));
const consoleId = /^console\.[a-zA-Z0-9]{8}$/;
const read = file => fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';

// Observe the existing Linux flock without racing the worker by taking its lock.
function locked(dir) {
  const file = path.join(dir,'worker.lock');
  if (!fs.existsSync(file)) return false;
  const {dev,ino} = fs.statSync(file,{bigint:true});
  const major = ((dev >> 8n) & 4095n) | ((dev >> 32n) & ~4095n);
  const minor = (dev & 255n) | ((dev >> 12n) & ~255n);
  return fs.readFileSync('/proc/locks','utf8').split('\n').some(line => {
    const m = line.match(/ FLOCK\s+ADVISORY\s+WRITE\s+\d+\s+([a-f0-9]+):([a-f0-9]+):(\d+) /i);
    return m && BigInt('0x'+m[1])===major && BigInt('0x'+m[2])===minor && BigInt(m[3])===ino;
  });
}
function progress(folder) {
  const rows = read(path.join(folder,'reads.csv')).split(/\r?\n/);
  const header = rows.shift();
  const passed = new Set(rows.filter(row => targets.has(row))).size;
  return {passed, complete:header==='channel,contract,result' && passed===90 && rows.length===90};
}
function consoles(dir, busy) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory() && consoleId.test(e.name))
    .map(({name:id})=>{
      const folder = path.join(dir,id);
      const log = path.join(folder,'run.log');
      const exit = path.join(folder,'exit');
      const stat = fs.statSync(fs.existsSync(log)?log:folder);
      const started = (stat.birthtimeMs>0 ? stat.birthtime : stat.mtime).toISOString();
      const code = read(exit);
      const row = {id,started,source:'console',status:'interrupted'};
      if (code) {
        row.finished = fs.statSync(exit).mtime.toISOString();
        row.status = code==='75'?'paused':'failed';
        if (code==='0' && progress(folder).complete) {
          const fd=fs.openSync(log,'r');
          try {
            const buf=Buffer.alloc(512);
            const n=fs.readSync(fd,buf,0,512,Math.max(0,fs.fstatSync(fd).size-512));
            if(buf.toString('utf8',0,n).trimEnd().endsWith('PASS_FULL_READ channels=20 peers_per_channel=8 reads=90')) row.status='ready';
          } finally { fs.closeSync(fd); }
        }
      }
      return row;
    }).sort((a,b)=>b.started.localeCompare(a.started)).map((row,i)=>{
      if(i===0 && busy && !row.finished) row.status='running';
      return row;
    });
}
function current(dir,active) {
  const latest = read(path.join(dir,'latest.json'));
  const web = latest ? JSON.parse(latest) : {status:'idle'};
  if (active) return web;
  const busy = locked(dir);
  const external = consoles(dir,busy)[0];
  if (external && (!web.started || external.started>web.started || external.id===web.id)) {
    if (external.id===web.id && web.job) external.job=web.job;
    if (!busy || external.status==='running') return external;
  }
  if (busy) return web.status==='running'?web:{status:'running',source:'external'};
  if (web.status==='running') web.status='interrupted';
  return web;
}
module.exports={current,consoles,locked,consoleId,progress};
