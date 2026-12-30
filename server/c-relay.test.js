'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const d=require('./dynamic-c'),{coordinator}=require('./c-relay'),{transmit}=require('./c-adaptive');
const population={phone:1,sensor:1,queue:true,radio:true,adaptive:true,relay:true};
const link=(v=-4000,i=1)=>({servingCell:'antenna-'+i,sinrMilliDb:v,energyMicroJ:2,freeHz:2,usedCapacity:0,maxCapacity:1,distanceM:3,rssiMilliDbm:-90000});
const sensor={sensor:true,contract:'LocationBasedIoTConnection',device:'s1',org:2,x:12,y:15,outcome:'valid'};
const phone=()=>({sensor:false,device:'u1',contract:'LocationBasedAssignment',channel:'datachannel',seq:7,x:0,y:0,org:1});
function setup(mode){
 const calls=[];let left=1000;
 const client={
  rank:async r=>r.sensor===false?Array.from({length:8},(_,i)=>link(-4000-i,i+1)):[{...link(-500,2),freeHz:mode==='full'?0:2}],
  lookup:async(t,f,id)=>f==='EnergyOf'?{remainingMicroJ:left}:{dealID:id,edgeEntity:'u1',relayEntity:'s1',directEnergyMicroJ:1000,relayedEnergyMicroJ:100,savedMicroJ:900,paidMicro:40},
  send:async(t,args)=>{
    calls.push([t.fn,t.org,...args]);
    if(t.fn==='RelayFor'){
      t.txid='deal';t.block='42';
      if(mode==='timeout')throw Error('timeout');
      if(mode==='decline'){t.failureStage='endorsement';throw Object.assign(Error(),{details:[{message:'relaying costs more than it saves'}]});}
      if(mode!=='off')left-=300;
    }else t.txid='app';
    return 'valid';
  }
 };
 const relay=coordinator(client,'run');relay.observe(sensor);
 const row=phone(),act=()=>relay.assist(row,link(),()=>false,()=>10);
 return {row,relay,act,client,calls};
}
test('relay requires smart mode, preview has no deal',()=>{
 a.throws(()=>d.config({population:{...population,adaptive:false}}));
 a.throws(()=>d.config({population:{...population,relay:1}}));
 const r=d.preview(d.config({population,seconds:10}));
 a.ok(!r.rows.some(x=>x.relay));
});
test('strong phones, sensors, failed connections and full cells cannot trigger payment',async()=>{
 const x=setup('full');await x.act();a.equal(x.row.relay.status,'no_eligible');
 const y=setup();await y.relay.assist(y.row,link(0));a.ok(!y.row.relay);
 await y.relay.assist({...sensor},link());y.relay.observe({...sensor,outcome:'invalid'});await y.act();
 a.equal(y.row.relay.status,'no_nearby');a.equal(x.calls.length+y.calls.length,0);
});
test('confirmed market write redirects gateway while preserving phone data and separate receipt',async()=>{
 const {row,relay,client,calls}=setup();
 const status=await transmit({row,relay,client,task:{select(){},args:['u1','0','0']},smart:true,elapsed:()=>100,halt:()=>false});
 a.equal(status,'valid');a.equal(row.txid,'app');a.equal(row.relay.txid,'deal');
 a.equal(row.relay.netMicroJ,600);a.equal(row.relay.paidMicro,40);
 a.deepEqual(calls[1],[undefined,2,'u1','0','0']);
 const m=require('../public/c-figures').measure({elapsed:100,config:{population},rows:[{...row,outcome:status}]},[]);
 a.equal(m.values.relayNet,600);a.equal(m.writes,1);
});
test('unknown outcome never replays and quarantines sensor, decline stays separate',async()=>{
 for(const mode of ['timeout','decline','off']){
  const x=setup(mode);await x.act();await x.act();
  a.equal(x.calls.length,1);a.equal(x.row.relay.netMicroJ,undefined);
  a.equal(x.row.relay.status,({timeout:'unconfirmed',decline:'declined',off:'valid'})[mode]);
  if(mode==='timeout'){const r=phone();await x.relay.assist(r,link(),()=>false,()=>0);a.equal(r.relay.status,'no_nearby');}
 }
});
test('parallel phones cannot reserve the same relay, stop before settlement',async()=>{
 const x=setup();await Promise.all([x.act(),x.relay.assist({...phone(),seq:8},link(),()=>false,()=>0)]);
 a.equal(x.calls.length,1);
 const y=setup();await y.relay.assist(y.row,link(),()=>true,()=>0);a.equal(y.calls.length,0);
});
test('full queued run with mocked Fabric: sensor connects before assisting and accounting stays separate',async()=>{
 const config=d.config({population,seconds:10,speed:0,limit:1,users:1,iot:1});
 const sites=d.preview(config).sites;
 for(let seed=1;seed<500;seed++){
   config.seed=seed;
   const plan=d.planner(config,sites,'trial'),u=plan(0,0,null,0).row,s=plan(1,0,null,1).row;
   if(Math.hypot(u.x-s.x,u.y-s.y)<1400)break;
 }
 const r=d.newRun(config,'fabric');
 let now=0,connected=false,deals=0,app=0;
 const client={sites:async()=>sites,close:async()=>{},
   rank:async x=>sites.map((_,i)=>link(x.device.endsWith('S1')?-500:-4100,i+1)),
   lookup:async(t,f,id)=>f==='EnergyOf'?{remainingMicroJ:500}:{dealID:id,edgeEntity:'dc-'+r.id+'-U1',relayEntity:'dc-'+r.id+'-S1',savedMicroJ:8,directEnergyMicroJ:10,relayedEnergyMicroJ:2,paidMicro:1},
   send:async t=>{if(t.fn==='RelayFor'){a.ok(connected);deals++;}else app++;
     if(t.contract==='LocationBasedIoTConnection')connected=true;return 'valid';}};
 await d.execute(r,client,()=>{},()=>now,async ms=>{now+=ms;await new Promise(setImmediate)});
 a.equal(r.status,'finished');a.ok(deals>0);a.equal(app,20);a.equal(r.rows.length,20);
 a.equal(deals,r.rows.filter(x=>x.relay?.status==='valid').length);
});
test('best signal compares all nearby sensors even with a strong direct cell',async()=>{
 const {client,row,calls}=setup(),relay=coordinator(client,'q',true);
 for(let i=1;i<=5;i++)relay.observe({...sensor,device:'s'+i,x:i===5?1200:i*10,y:0});
 client.rank=async s=>[{...link([0,2000,3000,4000,6000,18000][+s.device[1]],2),energyMicroJ:s.device==='s4'?30:2}];
 await relay.assist(row,link(3000),()=>false,()=>0);
 a.equal(row.relay.sensor,'s4');a.equal(row.relay.routeDb,6);a.equal(calls.length,1);
 a.equal(row.relay.candidates.length,5);
 a.ok(row.relay.candidates[4].routeDb<6);
});
test('equal quality favors direct, bypasses stickiness, checks nonspatial phone requests',async()=>{
 const {client,row,calls}=setup(),relay=coordinator(client,'q',true);
 relay.observe(sensor);row.contract='AuthenticateUser';
 client.rank=async r=>{a.equal(r.contract,'LocationBasedAssignment');return r.device==='u1'?Array.from({length:8},(_,i)=>link(i===3?5000:2000,i+1)):[link(5000,2)]};
 const task={last:'antenna-1',select(c){row.org=+c.servingCell.slice(-1)},args:[]};
 await transmit({row,relay,client,task,smart:true,elapsed:()=>0,halt:()=>false});
 a.equal(row.org,4);a.equal(row.relay.directDb,5);a.equal(calls.length,1);a.equal(row.relay.status,'no_eligible');
});
test('signal mode requires relay and survives suite config',()=>{
 a.throws(()=>d.config({population:{...population,relay:false,bestSignal:true}}));
 a.ok(d.config({test:{name:'suite'},population:{...population,bestSignal:true}}).population.bestSignal);
});
