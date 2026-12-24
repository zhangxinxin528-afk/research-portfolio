import { validateProject } from './shared/model.js';
import { checkGenericRun } from './shared/checks.js';
import { buildFlowsheetBalance } from './shared/balance.js';
import { describeSolverFailure } from './shared/run-diagnostics.js';

let programPromise;
async function loadNativeProgram() {
  programPromise ??= (async () => {
    // The .NET loader needs sidecar mode when our message handler already exists.
    globalThis.dotnetSidecar = true;
    const { dotnet } = await import('./engine/_framework/dotnet.js');
    const runtime = await dotnet.create();
    const exports = await runtime.getAssemblyExports(runtime.getConfig().mainAssemblyName);
    return exports.Program;
  })();
  return programPromise;
}

export async function executeDwsimProject(project, { runId = crypto.randomUUID(), loadProgram = loadNativeProgram, includeNativeCase = false, onProgress = () => {} } = {}) {
  const checked = validateProject(project);
  const identity = { runId, physicalFingerprint: checked.physicalFingerprint, inputSnapshot: checked.model, projectSnapshot: structuredClone(project) };
  if (!checked.ok || !checked.canRun) return { report: { status: 'INVALID_INPUT', identity, inputState: { issues: checked.issues }, result: null } };
  try {
    const started = performance.now();
    onProgress('runtime-bootstrap');
    const program = await loadProgram(), savePath = `/cases/${runId}.dwxmz`;
    const runtimeReady = performance.now();
    onProgress('solver-running');
    const raw = JSON.parse(await program.Run(JSON.stringify({ runId, model: checked.model, savePath })));
    const engineFinished = performance.now();
    const solverOk = raw.ok === true && raw.solver?.ok === true;
    onProgress('checking-results');
    const checkState = checkGenericRun(checked.model, raw);
    const status = !solverOk ? 'ENGINE_FAILED' : checkState.status === 'PASS' ? 'PASS' : 'CHECK_FAILED';
    const report = { status, identity: { ...identity, engine: { ...raw.engine, platform: 'Browser WebAssembly', browserLocal: true } }, checkState, resultStale: false,
      executionState: { status: solverOk ? 'completed' : 'error', message: (raw.error ?? describeSolverFailure(raw.solver?.errors ?? [])) || undefined,
        solver: raw.solver, savedCasePath: raw.savedCasePath, reopen: raw.reopen?.ok === true, browserLocal: true, nativeWebAssembly: true },
      inputReadback: raw.inputReadback, reopenReadback: raw.reopen,
      result: status === 'PASS' ? raw.readback : null,
      flowsheetBalance: status === 'PASS' ? buildFlowsheetBalance(checked.model, raw.readback) : null,
      diagnosticReadback: status === 'PASS' ? undefined : raw.readback };
    const checksFinished = performance.now();
    report.executionState.timingMs = { runtimeBootstrap: runtimeReady - started,
      engineRunIncludingSaveReopen: engineFinished - runtimeReady, checksAndBalances: checksFinished - engineFinished,
      nativeFileRead: 0, total: checksFinished - started };
    if (!includeNativeCase || !raw.savedCasePath) return { report };
    const nativeCase = { runId, path: raw.savedCasePath, fileName: `${runId}.dwxmz`, base64: program.SavedCaseBase64(raw.savedCasePath) };
    const fileFinished = performance.now();
    report.executionState.timingMs.nativeFileRead = fileFinished - checksFinished;
    report.executionState.timingMs.total = fileFinished - started;
    return { report, nativeCase };
  } catch (error) {
    return { report: { status: 'ENGINE_FAILED', identity, executionState: { status: 'error', message: error.message }, result: null } };
  }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }) => self.postMessage(await executeDwsimProject(data.project, {
    runId: data.runId, includeNativeCase: data.includeNativeCase === true,
    onProgress: stage => self.postMessage({ type: 'progress', stage }),
  }));
}
