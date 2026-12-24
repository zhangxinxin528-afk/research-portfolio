import { calculateNaclBoiling } from './shared/aqueous/nacl-boiling.js';
import { calculateAqueous } from './shared/aqueous/calculator.js';
import { calculateWaterProcess } from './shared/aqueous/water-process.js';
import { calculateNaclProcess, calculateNaclProcessWithSpecifications } from './shared/aqueous/nacl-process.js';

let mixedSaltCalculator;

export function executeAqueousRequest({ id, request }) {
  const workerEvidence = { hasDocument: typeof document !== 'undefined', executionSurface: 'Web Worker' };
  try { return { id, ok: true, result: request.kind === 'water-evaporator' || request.kind === 'inert-wet-solid-dryer'
    ? calculateWaterProcess(request) : request.kind === 'nacl-vacuum-boiling' ? calculateNaclBoiling(request) : request.model === 'NaCl-Archer1992-IF97'
      ? calculateNaclProcess(request) : calculateAqueous(request), workerEvidence }; }
  catch (error) { return { id, ok: false, error: error.message, trials: error.trials, workerEvidence }; }
}

export async function dispatchAqueousRequest(data) {
  if (data.request.kind === 'mixed-salt-flow-project') {
    const workerEvidence = { hasDocument: typeof document !== 'undefined', executionSurface: 'Web Worker' };
    try {
      if (data.mixedSaltMaterialFlow !== true) throw Object.assign(
        new Error('Connected mixed-salt flows are pending validation with this browser build.'), { code: 'MIXED_SALT_CAPABILITY' });
      mixedSaltCalculator ??= Promise.all([import('./browser-phreeqc-calculator.js'), import('./shared/aqueous/mixed-salt-flow.js')])
        .then(async ([{ getPhreeqcServices }, { createMixedSaltFlowCalculator }]) => {
          const { runtime, loadDatabase } = await getPhreeqcServices();
          return createMixedSaltFlowCalculator(runtime, loadDatabase);
        });
      return { id: data.id, ok: true, result: await (await mixedSaltCalculator)(data.request), workerEvidence };
    } catch (error) { return { id: data.id, ok: false, error: error.message, code: error.code, checks: error.checks, workerEvidence }; }
  }
  if (data.request.kind === 'nacl-flow-project') {
    const workerEvidence = { hasDocument: typeof document !== 'undefined', executionSurface: 'Web Worker' };
    try {
      const { solveNaclFlowProject } = await import('./shared/aqueous/nacl-flow.js');
      return { id: data.id, ok: true, result: await solveNaclFlowProject(data.request), workerEvidence };
    } catch (error) { return { id: data.id, ok: false, error: error.message, code: error.code, workerEvidence }; }
  }
  if (data.request.model === 'NaCl-Archer1992-IF97') {
    const workerEvidence = { hasDocument: typeof document !== 'undefined', executionSurface: 'Web Worker' };
    try { return { id: data.id, ok: true, result: await calculateNaclProcessWithSpecifications(data.request), workerEvidence }; }
    catch (error) { return { id: data.id, ok: false, error: error.message, trials: error.trials, workerEvidence }; }
  }
  if (data.request.database) {
    if (data.request.process) {
      const { executePhreeqcProcessRequest } = await import('./browser-phreeqc-process.js');
      return executePhreeqcProcessRequest(data);
    }
    const { executePhreeqcRequest } = await import('./browser-phreeqc-calculator.js');
    return executePhreeqcRequest(data);
  }
  return executeAqueousRequest(data);
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope)
  self.onmessage = async ({ data }) => self.postMessage(await dispatchAqueousRequest(data));
