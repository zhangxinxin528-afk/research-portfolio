import { getPhreeqcServices } from './browser-phreeqc-calculator.js';
import { createPhreeqcProcessCalculator } from './shared/aqueous/phreeqc-process.js';

let calculator;
export async function executePhreeqcProcessRequest({ id, request }) {
  try {
    calculator ??= getPhreeqcServices().then(({ runtime, loadDatabase }) => createPhreeqcProcessCalculator(runtime, loadDatabase));
    const result = await (await calculator)(request, request.process, { verifyStored: true });
    return { id, ok: result.status === 'PASS', result, error: result.status === 'PASS' ? undefined : 'Process physical checks failed.',
      workerEvidence: { executionSurface: 'Web Worker', hasDocument: typeof document !== 'undefined' } };
  } catch (error) { return { id, ok: false, error: error.message, checks: error.checks }; }
}
