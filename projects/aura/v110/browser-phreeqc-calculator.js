import { PhreeqcRuntime } from './shared/aqueous/phreeqc-runtime.js';
import { createPhreeqcCalculator } from './shared/aqueous/phreeqc-calculator.js';

let calculator, services;
async function loadServices() {
  const base = new URL('./engine/aqueous/', import.meta.url);
  const manifest = await (await fetch(new URL('manifest.json', base))).json();
  const read = async (file, expectedHash) => {
    const response = await fetch(new URL(file, base));
    if (!response.ok) throw new Error(`Aqueous resource unavailable: ${file}.`);
    const bytes = await response.arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(value => value.toString(16).padStart(2, '0')).join('');
    if (hash !== expectedHash) throw new Error(`Aqueous resource hash mismatch: ${file}.`);
    return bytes;
  };
  const { default: createModule } = await import(new URL('iphreeqc.mjs', base));
  const module = await createModule({ wasmBinary: await read('iphreeqc.wasm', manifest.wasmSha256) });
  const loadDatabase = async name => {
    const record = manifest.databases[name];
    if (!record) throw new Error(`Aqueous database unavailable: ${name}.`);
    return { text: new TextDecoder().decode(await read(name, record.sha256)), source: {
      engineVersion: manifest.version, engineWasmSha256: manifest.wasmSha256, database: name, ...record,
      sourceZipSha256: manifest.sourceZipSha256, sourceUrl: manifest.sourceUrl, noticeUrl: new URL('NOTICE.txt', base).href } };
  };
  return { runtime: new PhreeqcRuntime(module), loadDatabase };
}

export const getPhreeqcServices = () => services ??= loadServices();

export async function executePhreeqcRequest({ id, request, verifyStored = false }) {
  try {
    calculator ??= getPhreeqcServices().then(({ runtime, loadDatabase }) => createPhreeqcCalculator(runtime, loadDatabase));
    const result = await (await calculator)(request, { verifyStored });
    return { id, ok: result.status === 'PASS', result,
      error: result.status === 'PASS' ? undefined : 'Aqueous physical checks failed.',
      workerEvidence: { executionSurface: 'Web Worker', hasDocument: typeof document !== 'undefined',
        isWorker: typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope } };
  } catch (error) { return { id, ok: false, error: error.message, nativeWarnings: error.nativeWarnings }; }
}
