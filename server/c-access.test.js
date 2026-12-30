'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const A=require('../public/c-access'),d=require('./dynamic-c');
const run=()=>({id:'R',mode:'fabric',config:{population:{},users:3,iot:2},rows:[]});
const contract={auth:'authchannel/AuthenticateUser',iot:'authchannel/AuthenticateIoT',service:'datachannel/LocationBasedAssignment',connect:'iotchannel/LocationBasedIoTConnection',bw:'iotchannel/LocationBasedIoTBandwidth'};
function add(r,id,key,props={}){
 const [channel,name]=contract[key].split('/');
 r.rows.push({device:'dc-R-'+id,seq:r.rows.length,start:0,channel,contract:name,kind:'flow',outcome:'valid',attempts:1,...props});
}
const relay={status:'valid',used:true,sensor:'dc-R-S1'};
test('distinct service, auth and bandwidth counts, including unseen devices',()=>{
 const r=run();add(r,'U1','auth');add(r,'U1','auth');add(r,'U2','auth');add(r,'S1','iot');add(r,'S1','connect');add(r,'S1','bw');add(r,'U1','service',{relay});
 const m=A.measure(r);a.equal(m.auth,3);a.equal(m.served,2);a.equal(m.groups[0].registered,null);a.equal(m.groups[1].bandwidth,1);
 a.deepEqual(m.routes,[0,1,0,2]);a.equal(m.devices.length,5);a.equal(m.helpers,1);
 a.equal(A.figures(m).length,3);a.equal(A.csv(m,r.id).split('\r\n').length,6);
});
test('last successful assignment wins, a successful relay deal alone is insufficient',()=>{
 const r=run();
 add(r,'U1','service',{relay});add(r,'U1','service',{outcome:'unconfirmed'});
 add(r,'U2','service',{relay,outcome:'invalid'});add(r,'U3','service',{relay,attempts:2});
 a.deepEqual(A.measure(r).routes,[1,1,0,1]);
 add(r,'U1','service');const m=A.measure(r);
 a.deepEqual(m.routes,[2,0,0,1]);a.equal(m.devices[3].assists,1);a.equal(m.devices[0].seq,4);
 add(r,'U2','service',{relay:{status:'valid'}});a.deepEqual(A.measure(r).routes,[2,0,1,0]);
});
test('no preview confirmations, no cross-run attribution, no mixed traffic',()=>{
 const r=run();add(r,'U1','service',{device:'dc-X-U1'});add(r,'U1','service',{kind:'weighted'});
 a.equal(A.measure(r).served,0);a.equal(A.measure({...r,mode:'preview'}),null);a.equal(A.measure({...r,config:{}}),null);
});
test('actual population planner and mock confirmations match panel identifiers',async()=>{
 const c=d.config({users:3,iot:2,speed:0,seconds:10,population:{phone:.5,sensor:.5,queue:true}});
 const r=d.newRun(c,'mock');let now=0;
 await d.execute(r,{sites:async()=>d.preview(c).sites,send:async()=>'valid',close:async()=>{}},()=>{},()=>now,async n=>{now+=n;await new Promise(setImmediate)});
 const m=A.measure(r);a.equal(m.served,5);a.equal(m.auth,5);a.equal(m.groups[1].bandwidth,2);
});
