'use strict';
const fs = require('fs');

// A deployment may expose a cumulative microjoule counter for a documented
// measurement domain. Stop using a window if any sample fails or goes backwards.
function startCounter(file) {
  if (!file) return null;
  let first, last, valid = true;
  function sample() {
    if (!valid) return;
    try {
      const raw = fs.readFileSync(file, 'utf8').trim();
      if (!/^\d+$/.test(raw)) throw Error();
      const reading = BigInt(raw);
      if (last !== undefined && reading < last) throw Error();
      first ??= reading;
      last = reading;
    } catch { valid = false; }
  }
  sample();
  return {sample, finish() {
    sample();
    return valid ? Number(last - first) / 1e6 : null;
  }};
}
module.exports = {startCounter};
