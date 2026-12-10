'use strict';
// Caliper loads this module in its worker; the standard workload owns argument generation.
const fs = require('fs');
const path = require('path');
const {performance} = require('perf_hooks');

exports.createWorkloadModule = () => {
  let base, file;
  const samples = [];
  return {
    async initializeWorkloadModule(index, workers, round, args, adapter, context) {
      base = require(args.genericModule).createWorkloadModule();
      file = path.join(args.traceDirectory, 'trace-' + index + '.json');
      const measured = Object.create(adapter);
      measured.sendRequests = async request => {
        const bytes = request.contractArguments.reduce((sum, arg) => sum + Buffer.byteLength(String(arg)), 0);
        const start = performance.timeOrigin + performance.now();
        try { return await adapter.sendRequests(request); }
        finally { samples.push([start, performance.timeOrigin + performance.now(), bytes]); }
      };
      await base.initializeWorkloadModule(index, workers, round, args, measured, context);
    },
    submitTransaction() { return base.submitTransaction(); },
    async cleanupWorkloadModule() {
      try { await base.cleanupWorkloadModule(); }
      finally {
        fs.writeFileSync(file+'.tmp', JSON.stringify(samples), {mode:0o600});
        fs.renameSync(file+'.tmp',file);
      }
    }
  };
};
