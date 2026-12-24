import { validateProject } from './shared/model.js';
import { browserCapabilities } from './browser-migration.js';

// Study JSON lives in JS memory; native engine files remain in its WASM filesystem.
const files = new Map(), directories = new Set();
export const join = (...parts) => parts.join('/').replace(/\/{2,}/g, '/');
export const resolve = path => path.startsWith('/') ? path : `/${path}`;
export async function mkdir(path) { directories.add(path); }
export async function writeFile(path, content) { files.set(path, String(content)); }
export async function readFile(path) {
  if (!files.has(path)) throw Object.assign(new Error(`No browser evidence file: ${path}`), { code: 'ENOENT' });
  return files.get(path);
}
export async function stat(path) {
  if (!files.has(path) && !directories.has(path)) throw Object.assign(new Error(`No browser evidence file: ${path}`), { code: 'ENOENT' });
  return { isFile: () => files.has(path), isDirectory: () => directories.has(path) };
}
export function clearAnalysisFiles() { files.clear(); directories.clear(); }
export async function executeGenericCase() { throw new Error('Browser analysis requires an injected browser Worker runner.'); }

export function createBrowserRunner(workerFactory, engineIdentity = browserCapabilities.engineIdentity) {
  // A study runs points sequentially; keep its initialized engine until disposal.
  let worker = null;
  const dispose = () => {
    if (worker) { worker.onmessage = null; worker.onerror = null; worker.terminate(); worker = null; }
  };
  const runner = (project, directory, { runId = crypto.randomUUID(), signal } = {}) => new Promise((resolveReport, reject) => {
    const checked = validateProject(project), snapshot = structuredClone(project);
    if (signal?.aborted) { dispose(); resolveReport(cancelled()); return; }
    worker ??= workerFactory();
    function finish(report) {
      signal?.removeEventListener('abort', abort);
      worker.onmessage = null; worker.onerror = null;
      if (report.status !== 'PASS') dispose();
      report.identity = { ...report.identity, runId, physicalFingerprint: checked.physicalFingerprint, projectSnapshot: snapshot, inputSnapshot: checked.model,
        engine: { ...engineIdentity, ...report.identity?.engine } };
      resolveReport(report);
    }
    function cancelled() { return { status: 'ENGINE_CANCELLED', executionState: { status: 'cancelled', message: 'Browser calculation cancelled.' }, result: null }; }
    function abort() { finish(cancelled()); }
    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (signal?.aborted || data.type === 'progress') return;
      if (data.report) finish(data.report);
      else finish({ status: 'ENGINE_FAILED', executionState: { message: data.error?.message ?? String(data.error) }, result: null });
    };
    worker.onerror = event => {
      signal?.removeEventListener('abort', abort); dispose(); reject(new Error(event.message));
    };
    worker.postMessage({ project: snapshot, runId });
  });
  runner.dispose = dispose;
  return runner;
}
