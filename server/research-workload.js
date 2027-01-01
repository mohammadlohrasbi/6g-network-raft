'use strict';
// Caliper loads this module in its worker; the standard workload owns argument generation.
const fs = require('fs');
const path = require('path');
const {performance} = require('perf_hooks');

exports.createWorkloadModule = () => {
  let base, file, query;
  const samples = [];
  return {
    async initializeWorkloadModule(index, workers, round, args, adapter, context) {
      file = args.traceDirectory && path.join(args.traceDirectory, 'trace-' + index + '.json');
      const measured = Object.create(adapter);
      let cursor=index, sequence=0, policyCursor=index;
      if(args.policyKeys&&(!Number.isInteger(workers)||workers<1||!Number.isInteger(index)||index<0||index>=workers||
         args.contractName!=='UpdatePolicy'||args.queryOnly||!args.policyKey||args.policyKeys[0]!==args.policyKey||
         new Set(args.policyKeys).size!==args.policyKeys.length))throw Error('Invalid policy workload');
      measured.sendRequests = async request => {
        // Existing installations can have an older generated generic-write.js.
        // Correct typed parameters before measuring bytes or adding padding.
        if(!args.queryOnly && !args.marketOperation){
          const i=++sequence;
          if(args.contractName==='VerifyIdentity')request.contractArguments[1]=i%5===0?'false':'true';
          if(args.contractName==='LocationBasedAntennaConfig')request.contractArguments[0]='antenna-'+(1+i%8);
        }
        if(args.policyKey && !args.queryOnly){
          // Each worker owns a disjoint stride; reserve the slot before any await.
          const key=args.policyKeys?args.policyKeys[policyCursor]:args.policyKey;
          if(!key)throw Error('UpdatePolicy key pool exhausted');
          policyCursor+=workers;
          request.contractArguments[0]=key;
        }
        const size = request.contractArguments.reduce((sum, arg) => sum + Buffer.byteLength(String(arg)), 0);
        let bytes = size;
        if (args.argBytes) {
          if (size > args.argBytes) throw Error('Requested argument size is below the generated argument length');
          // Preserve reference IDs. These three antenna contracts have a text field at index 1.
          const field = args.policyKey || args.params[0] === 'antennaID' ? 1 : 0;
          request.contractArguments[field] += 'x'.repeat(args.argBytes - size);
          bytes = args.argBytes;
        }
        let org;
        if(args.routing){
          org=args.routing.orgs[cursor];
          if(!org)throw Error('Caliper worker exceeded organization quota');
          cursor+=workers;
          request.invokerMspId=args.routing.msps[org-1];
        }
        const start = performance.timeOrigin + performance.now();
        let success=null;
        try {
          const response=await adapter.sendRequests(request);
          const status=Array.isArray(response)?response[0]:response;
          if(typeof status?.IsSuccessful==='function')success=status.IsSuccessful();
          return response;
        } catch(error){success=false;throw error;}
        finally { if(file)samples.push([start, performance.timeOrigin + performance.now(), bytes, success,...(org?[org]:[])]); }
      };
      if (args.queryOnly) {
        query = () => measured.sendRequests({contractId:args.contractId, invokerMspId:args.mspId,
          contractFunction:'QueryAllAssets', contractArguments:[], readOnly:true});
        return;
      }
      base = require(args.genericModule).createWorkloadModule();
      await base.initializeWorkloadModule(index, workers, round, args, measured, context);
    },
    submitTransaction() { return query ? query() : base.submitTransaction(); },
    async cleanupWorkloadModule() {
      try { if (base) await base.cleanupWorkloadModule(); }
      finally {
        if(file){
        fs.writeFileSync(file+'.tmp', JSON.stringify(samples), {mode:0o600});
        fs.renameSync(file+'.tmp',file);
        }
      }
    }
  };
};
