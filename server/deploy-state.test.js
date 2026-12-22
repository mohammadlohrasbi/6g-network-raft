'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {current,progress,consoleId}=require('./deploy-state');
const {CHANNEL_CHAINCODE_MAP:map}=require('./bench-catalog');
const rows=Object.entries(map).flatMap(([ch,list])=>list.map(cc=>[ch,cc,'PASS'].join(',')));
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const folder=path.join(dir,'console.A1234567');
  fs.mkdirSync(folder);
  const write=(name,data)=>fs.writeFileSync(path.join(folder,name),data);
  const csv=list=>write('reads.csv',['channel,contract,result',...list].join('\n')+'\n');
  write('run.log','PASS_FULL_READ channels=20 peers_per_channel=8 reads=90\n');
  return {dir,folder,write,csv};
}
test('real console lock takes precedence over stale dashboard and clears on release',t=>{
  const {dir,csv}=fixture(t);
  csv(rows.slice(0,44));
  fs.writeFileSync(path.join(dir,'latest.json'),JSON.stringify({status:'failed',started:'2020-01-01'}));
  const result=execFileSync('flock',[path.join(dir,'worker.lock'),process.execPath,'-e',
    "console.log(JSON.stringify(require('./deploy-state').current(process.argv[1],false)))",dir],{cwd:__dirname});
  assert.equal(JSON.parse(result).status,'running');
  assert.equal(current(dir,false).status,'interrupted');
  assert.equal(current(dir,true).status,'failed');
});
test('only exact catalog, success marker and zero exit enable readiness',t=>{
  const {dir,folder,csv,write}=fixture(t);
  csv(rows); write('exit','0\n');
  assert.equal(current(dir,false).status,'ready');
  csv([...rows.slice(1),rows[1]]);
  assert.equal(progress(folder).passed,89);
  assert.equal(current(dir,false).status,'failed');
  csv(rows); write('exit','75'); assert.equal(current(dir,false).status,'paused');
  write('exit','1'); assert.equal(current(dir,false).status,'failed');
  write('run.log','partial');write('exit','0');assert.equal(current(dir,false).status,'failed');
  assert.equal(consoleId.test('console.../../xx'),false);
});
test('later web run and associated benchmark are preserved',t=>{
  const {dir}=fixture(t);
  fs.writeFileSync(path.join(dir,'latest.json'),JSON.stringify({status:'ready',started:'2999-01-01',job:'abc'}));
  assert.equal(current(dir,false).job,'abc');
});
