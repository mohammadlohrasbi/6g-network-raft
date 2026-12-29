'use strict';
// Exercise the installed contract on a peer without submitting a transaction.
const {gatewayClient}=require('../server/dynamic-c');
const {coordinator}=require('../server/c-relay');
const {randomUUID}=require('node:crypto');
async function check(){
 const g=gatewayClient(),id=randomUUID(),market={channel:'datachannel',contract:'LocationBasedAssignment',org:1};
 try{
  const sites=await g.sites();
  const pairs=sites.flatMap((s,i)=>sites.slice(i+1).map(t=>[s,t])).sort(([s,t],[a,b])=>Math.hypot(s.x-t.x,s.y-t.y)-Math.hypot(a.x-b.x,a.y-b.y));
  let attempts=0;
  for(const [a,b] of pairs.slice(0,8)){
    const row={...market,seq:attempts,device:'dc-'+id+'-U1',x:Math.round((a.x+b.x)/2),y:Math.round((a.y+b.y)/2)};
    attempts++;
    const top=(await g.rank(row))[0];
    if(top.sinrMilliDb>=-3000)continue;
    for(const s of [a,b]){
      const fraction=Math.min(1,1400/Math.max(1,Math.hypot(s.x-row.x,s.y-row.y)));
      const sensor={x:Math.round(row.x+fraction*(s.x-row.x)),y:Math.round(row.y+fraction*(s.y-row.y)),device:'dc-'+id+'-S1',org:s.org};
      const sim={...g,send:async(tx,args)=>{
        if(tx.fn!=='RelayFor')throw Error('unexpected function');
        await g.send({...tx,op:'read'},args);
        return 'evaluated';
      }};
      const relay=coordinator(sim,id);
      // A fixture represents the already-connected sensor for this read-only probe.
      relay.observe({...sensor,sensor:true,contract:'LocationBasedIoTConnection',outcome:'valid'});
      const probe={...row};
      await relay.assist(probe,top,()=>false,Date.now);
      const z=probe.relay;
      console.log('READ_ONLY',z.status,z.directDb,z.candidates[0]?.sinrDb,z.candidates[0]?.meters,z.error||'');
      if(z.status==='evaluated'){console.log('PASS_RELAY_EVALUATION_NO_COMMIT');return;}
      if(z.status==='lookup_failed')throw Error('RankCells or EnergyOf failed');
    }
  }
  throw Error('No positive evaluation for these test positions');
 }finally{await g.close();}
}
check().catch(e=>{console.error(e.message);process.exitCode=1;});
