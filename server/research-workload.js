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
      file = path.join(args.traceDirectory, 'trace-' + index + '.json');
      const measured = Object.create(adapter);
      let cursor=index;
      measured.sendRequests = async request => {
        if(args.policyKey && !args.queryOnly)request.contractArguments[0]=args.policyKey;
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
        finally { samples.push([start, performance.timeOrigin + performance.now(), bytes, success,...(org?[org]:[])]); }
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
        fs.writeFileSync(file+'.tmp', JSON.stringify(samples), {mode:0o600});
        fs.renameSync(file+'.tmp',file);
      }
    }
  };
};
