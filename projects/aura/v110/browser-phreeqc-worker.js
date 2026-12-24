import { executePhreeqcRequest } from './browser-phreeqc-calculator.js';
export { executePhreeqcRequest };

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope)
  self.onmessage = async ({ data }) => self.postMessage(await executePhreeqcRequest(data));
