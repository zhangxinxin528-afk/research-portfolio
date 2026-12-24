import { validateProject, createTemplate } from './shared/model.js';
import { applyWorkspaceOperations, checkOperationRequest, replayReceipt } from './shared/operations.js';
import { reactionPhases } from './shared/kinetics.js';
import { applyThermoProfile, getCompoundCatalog, getCompoundMetadata, getThermoOptions } from './shared/thermo.js';
import { buildFlowsheetBalance } from './shared/balance.js';
import { getStudyOptions, describeStudy, executeStudy } from './shared/study.js';
import { describeDesignSpec, executeDesignSpec } from './shared/design-spec.js';
import { createBrowserTemplate } from './browser-templates.js';
import { browserCapabilities, browserSupportedUnits, createBrowserWorker } from './browser-migration.js';
import { createBrowserRunner, clearAnalysisFiles } from './browser-analysis.js';
import legacyNrtl from './catalog/native-nrtl.json' with { type: 'json' };

export { browserCapabilities, browserSupportedUnits };
const workspaceKey = 'luna-browser-v0.1';
const historyKey = `${workspaceKey}-runs`, libraryKey = `${workspaceKey}-projects`;
const copy = value => structuredClone(value);
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };

export function createBrowserRuntime({ storage = globalThis.localStorage, capabilities = browserCapabilities, workerFactory = createBrowserWorker,
  templateFactory = capabilities.engineIdentity?.nativeWebAssembly ? createTemplate : createBrowserTemplate,
  initialTemplate = new URLSearchParams(globalThis.location?.search ?? '').get('template') } = {}) {
  const native = capabilities.engineIdentity?.nativeWebAssembly === true;
  const globalCompounds = new Set(capabilities.compounds);
  const methodBounds = new Map(Object.entries({ nrtl: legacyNrtl.compounds, ...capabilities.propertyMethodCompounds })
    .map(([method, compounds]) => [method, new Set(compounds.filter(id => globalCompounds.has(id)))]));
  const methodCompounds = method => methodBounds.get(method) ?? globalCompounds;
  const template = name => native
    ? (name.startsWith('browser-') ? createBrowserTemplate(name) : templateFactory(name))
    : ['blank', 'browser-flash', 'browser-train', 'gas-flash'].includes(name) ? templateFactory(name) : createTemplate(name);
  const saved = storage.getItem(workspaceKey);
  let lastSaved = saved, heartbeat = null;
  const contextId = crypto.randomUUID(), leaseMs = 120000;
  let doc = saved ? JSON.parse(saved) : { schemaVersion: 3, revision: 0, project: templateFactory(native ? 'm1' : 'browser-flash'), undo: [], redo: [], run: { status: 'idle', runId: null } };
  const nativeCases = new Map();
  const rawLegacyHistory = storage.getItem(historyKey);
  doc.archive ??= JSON.parse(rawLegacyHistory ?? '[]');
  let legacyHistory = null;
  try {
    const parsed = JSON.parse(rawLegacyHistory ?? 'null');
    if (Array.isArray(parsed)) legacyHistory = parsed;
  } catch { /* Optional duplicate cleanup must not block an already migrated workspace. */ }
  const matchesEngine = report => report.identity?.engine?.name === capabilities.engineIdentity?.name
    && report.identity?.engine?.version === capabilities.engineIdentity?.version
    && report.identity?.engine?.coreSha256 === capabilities.engineIdentity?.coreSha256
    && report.identity?.engine?.runtimeSha256 === capabilities.engineIdentity?.runtimeSha256;
  if (doc.run.report && !matchesEngine(doc.run.report)) {
    doc.archive.push({ ...doc.run, reason: 'ENGINE_CHANGED' }); doc.run = { status: 'idle', runId: null };
  }
  let library = JSON.parse(storage.getItem(libraryKey) ?? '[]'), worker = null, idleWorker = null, activeAnalysis = null;
  const analysisJobs = Object.fromEntries(['study', 'design-spec'].map(kind => [kind, JSON.parse(storage.getItem(`${workspaceKey}-${kind}`) ?? 'null')]));
  for (const job of Object.values(analysisJobs)) if (job && ['running', 'cancelling'].includes(job.status)) {
    job.status = 'interrupted'; job.solution = null; job.message = 'Browser reload interrupted the analysis. Completed points are retained.';
  }
  for (const job of Object.values(analysisJobs)) if (job?.rows.some(row => row.report && !matchesEngine(row.report))) {
    job.status = 'interrupted'; job.solution = null; job.message = 'The calculation engine changed. Run this analysis again; previous points are retained.';
  }
  if (initialTemplate) {
    if (doc.run.contextId && doc.run.leaseExpiresAt > Date.now() && ['running', 'cancelling'].includes(doc.run.status))
      fail('RUN_IN_PROGRESS', 'A calculation is active in another browser page. Finish or cancel it there before opening a template.');
    if (doc.run.status !== 'idle' && doc.run.runId) doc.archive.push({ ...doc.run, reason: 'TEMPLATE_NAVIGATION' });
    doc.undo.push(copy(doc.project)); doc.redo = []; doc.project = template(initialTemplate); doc.revision++;
    doc.run = { status: 'idle', runId: null };
  }
  if (doc.run.status === 'running' && !(doc.run.contextId && doc.run.leaseExpiresAt > Date.now())) {
    doc.archive.push({ ...doc.run, status: 'interrupted', reason: 'BROWSER_RELOAD' });
    doc.run = { status: 'idle', runId: null };
  }
  const persist = (next = doc) => {
    // One atomic storage write includes inputs, undo, receipts and reports.
    // Older split history is read above once, then superseded by this document.
    try { const serialized = JSON.stringify(next); storage.setItem(workspaceKey, serialized); lastSaved = serialized; }
    catch { fail('STORAGE_WRITE_FAILED', 'The browser could not save the workspace. Free storage or export a backup before retrying.'); }
    if (legacyHistory !== null) {
      const savedRecords = new Set(next.archive.map(record => JSON.stringify(record)));
      if (legacyHistory.every(record => savedRecords.has(JSON.stringify(record)))) storage.removeItem(historyKey);
      legacyHistory = null;
    }
  };
  function checkedProject(project) {
    const checked = validateProject(project);
    if (!checked.ok) throw Object.assign(new Error('Invalid project structure.'), { code: 'INVALID_PROJECT', issues: checked.issues });
    return checked;
  }
  let currentValidation;
  const checkedCurrent = () => currentValidation ??= checkedProject(doc.project);
  function state() {
    const checked = checkedCurrent(), issues = [...checked.issues];
    const kinetics = capabilities.kinetics ?? { cstrModes: ['isothermal'], reactionPhases: ['vapor'] };
    const reactionTypes = capabilities.reactionTypes ?? ['kinetic'];
    if (!capabilities.propertyMethods.includes(doc.project.propertyMethod)) issues.push({ path: 'propertyMethod', code: 'BROWSER_SCOPE', message: 'This property method is pending migration to the browser engine.' });
    if (doc.project.thermo?.prPairs?.length && !capabilities.prParameterOverrides)
      issues.push({ path: 'thermo.prPairs', code: 'BROWSER_SCOPE', message: 'Explicit PR parameter overrides are pending validation with this browser engine.' });
    if (doc.project.thermo?.nrtlPairs?.some(pair => pair.temperatureRangeK !== undefined) && !capabilities.nrtlTemperatureRanges)
      issues.push({ path: 'thermo.nrtlPairs', code: 'BROWSER_SCOPE', message: 'Declared NRTL temperature ranges are pending validation with this browser engine.' });
    const allowedCompounds = methodCompounds(doc.project.propertyMethod);
    for (const compound of doc.project.compounds) if (!allowedCompounds.has(compound))
      issues.push({ path: 'compounds', code: 'BROWSER_SCOPE', message: `${compound} is unavailable for this property method in the browser engine. Search the compound catalog for supported alternatives.` });
    for (const unit of doc.project.units) if (!capabilities.units.includes(unit.type))
      issues.push({ path: `units.${unit.id}`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: ${unit.type} is unavailable in browser beta.` });
    const methodUnits = capabilities.propertyMethodUnits?.[doc.project.propertyMethod];
    const methodModes = capabilities.propertyMethodModes?.[doc.project.propertyMethod];
    for (const unit of doc.project.units) {
      if (methodUnits && !methodUnits.includes(unit.type))
        issues.push({ path: `units.${unit.id}`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: this equipment is pending validation with the selected property method.` });
      if (methodModes?.[unit.type] && !methodModes[unit.type].includes(unit.spec.mode))
        issues.push({ path: `units.${unit.id}.spec.mode`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: this mode is pending validation with the selected property method.` });
    }
    for (const unit of doc.project.units.filter(unit => unit.type === 'distillation_column'))
      if (unit.spec.solvingMethod === 'naphtali-sandholm' && !capabilities.columnSolvers?.includes('naphtali-sandholm'))
        issues.push({ path: `units.${unit.id}.spec.solvingMethod`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: this column solver is pending browser validation.` });
    for (const unit of doc.project.units.filter(unit => unit.type === 'distillation_column'))
      if (unit.spec.reuseConvergedProfile && !capabilities.columnProfileReuse)
        issues.push({ path: `units.${unit.id}.spec.reuseConvergedProfile`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: column profile reuse is pending validation with this browser engine.` });
    for (const unit of doc.project.units.filter(unit => ['pfr', 'cstr'].includes(unit.type)))
      if (!(kinetics.propertyMethods ?? ['peng-robinson']).includes(doc.project.propertyMethod))
        issues.push({ path: `units.${unit.id}.propertyMethod`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: this kinetic property method is pending browser validation.` });
    for (const unit of doc.project.units.filter(unit => unit.type === 'cstr')) {
      if (!kinetics.cstrModes.includes(unit.spec.mode)) issues.push({ path: `units.${unit.id}.spec.mode`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: this CSTR mode is pending browser validation.` });
      if (['steadyStateTolerance', 'maximumIterations', 'initialTimeSteps'].some(key => Object.hasOwn(unit.spec, key)) && !kinetics.cstrNumericalControls)
        issues.push({ path: `units.${unit.id}.spec`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: CSTR numerical controls are pending browser validation.` });
    }
    for (const reaction of doc.project.reactions ?? []) if (!(reaction.type === 'equilibrium' ? capabilities.equilibriumPhases ?? ['vapor'] : kinetics.reactionPhases).includes(reaction.phase))
      issues.push({ path: `reactions.${reaction.id}.phase`, code: 'BROWSER_SCOPE', message: `${reaction.name}: this reaction phase is pending browser validation.` });
    for (const reaction of doc.project.reactions ?? []) if (!reactionTypes.includes(reaction.type))
      issues.push({ path: `reactions.${reaction.id}.type`, code: 'BROWSER_SCOPE', message: `${reaction.name}: this reaction type is pending browser validation.` });
    for (const unit of doc.project.units.filter(unit => unit.type === 'gibbs_reactor'))
      if (!(capabilities.gibbsPhases ?? ['vapor']).includes(unit.spec.phase))
        issues.push({ path: `units.${unit.id}.spec.phase`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: this Gibbs reaction phase is pending browser validation.` });
    for (const unit of doc.project.units.filter(unit => ['equilibrium_reactor', 'gibbs_reactor'].includes(unit.type))) {
      const liquid = unit.type === 'gibbs_reactor' ? unit.spec.phase === 'liquid' : reactionPhases(unit.spec, doc.project).includes('liquid');
      const modes = unit.type === 'gibbs_reactor' ? capabilities.liquidGibbsModes : capabilities.liquidEquilibriumModes;
      if (liquid && !(modes ?? ['isothermal']).includes(unit.spec.mode))
        issues.push({ path: `units.${unit.id}.spec.mode`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: this liquid thermal mode is pending browser validation.` });
    }
    for (const unit of doc.project.units.filter(unit => unit.type === 'pfr')) {
      const set = doc.project.reactionSets?.find(set => set.id === unit.spec.reactionSetId);
      const phases = (doc.project.reactions ?? []).filter(reaction => set?.reactionIds.includes(reaction.id)).map(reaction => reaction.phase);
      if (phases.some(phase => !(kinetics.pfrPhases ?? ['vapor']).includes(phase))
        || !(kinetics.pfrSolvers ?? ['default', 'aura-rk45']).includes(unit.spec.solver)
        || !kinetics.pfrOdeTolerances && ['odeAbsoluteTolerance', 'odeRelativeTolerance'].some(key => unit.spec[key] !== undefined))
        issues.push({ path: `units.${unit.id}.spec`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: these PFR phase or numerical controls are pending browser validation.` });
    }
    for (const unit of doc.project.units.filter(unit => unit.type === 'heat_exchanger'))
      if (!(capabilities.exchangerModes ?? ['heat_duty', 'hot_outlet_temperature']).includes(unit.spec.mode)
        || unit.spec.flowDirection === 'co-current' && !capabilities.exchangerFlowDirections?.includes('co-current'))
        issues.push({ path: `units.${unit.id}.spec`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: this exchanger mode or flow direction is pending browser validation.` });
    for (const unit of doc.project.units.filter(unit => unit.type === 'three_phase_separator'))
      if (unit.spec.mode === 'temperature-pressure' && !capabilities.separatorModes?.includes('temperature-pressure'))
        issues.push({ path: `units.${unit.id}.spec`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: specified separator temperature and pressure are pending browser validation.` });
    for (const unit of doc.project.units.filter(unit => unit.type === 'absorption_column'))
      if (!(capabilities.stageColumnModes ?? ['absorption', 'stripping']).includes(unit.spec.mode))
        issues.push({ path: `units.${unit.id}.spec.mode`, unitId: unit.id, code: 'BROWSER_SCOPE', message: `${unit.tag}: this stage-column phase mode is pending browser validation.` });
    return copy({ schemaVersion: 3, revision: doc.revision, project: doc.project, issues, canRun: issues.length === 0,
      physicalFingerprint: checked.physicalFingerprint, run: doc.run, archive: doc.archive.map(({ report, ...record }) => ({ ...record, reportStatus: report?.status })),
      canUndo: doc.undo.length > 0, canRedo: doc.redo.length > 0, workerBusy: worker !== null || activeAnalysis !== null || ['queued', 'running', 'cancelling'].includes(doc.run.status),
      task: worker ? { id: doc.run.runId, status: 'running', kind: 'run' }
        : activeAnalysis ? { id: activeAnalysis.studyId, status: analysisJobs[activeAnalysis.kind].status, kind: activeAnalysis.kind } : null });
  }
  function editable(expectedRevision) {
    if (worker || activeAnalysis || ['queued', 'running', 'cancelling'].includes(doc.run.status)) fail('RUN_IN_PROGRESS', 'Wait for the current browser calculation or cancel it.');
    if (expectedRevision !== undefined && expectedRevision !== doc.revision) fail('REVISION_CONFLICT', 'The project changed. Refresh and try again.');
  }
  function apply(project, expectedRevision, history = true, draft = copy(doc), receipt = null, changes = []) {
    editable(expectedRevision);
    const checked = checkedProject(project), before = checkedCurrent();
    const changed = JSON.stringify(checked.project) !== JSON.stringify(doc.project);
    if (changed) {
      if (history) { draft.undo.push(copy(doc.project)); draft.undo = draft.undo.slice(-50); draft.redo = []; }
      draft.project = checked.project; draft.revision++;
    }
    if (checked.physicalFingerprint !== before.physicalFingerprint) {
      if (draft.run.runId) draft.archive.push({ ...draft.run, reason: 'PHYSICAL_EDIT' });
      draft.run = { status: 'idle', runId: null };
    }
    const result = { requestId: receipt?.requestId, revision: draft.revision, changed, physicalChanged: checked.physicalFingerprint !== before.physicalFingerprint, changes };
    if (receipt) draft.receipts = [...(draft.receipts ?? []), { key: receipt.key, signature: receipt.signature, result }].slice(-100);
    if (changed || receipt) { persist(draft); doc = draft; currentValidation = checked; }
    return { ...state(), ...(receipt ? { operationReceipt: { ...result, replayed: false } } : {}) };
  }
  function command(body) {
    if (body.type === 'operations') { const { type, ...batch } = body; checkOperationRequest(batch); }
    const receipt = body.requestId ? { ...replayReceipt(doc.receipts, body, 'browser'), requestId: body.requestId } : null;
    if (receipt?.existing) return { ...state(), operationReceipt: { ...receipt.existing.result, replayed: true } };
    editable(body.expectedRevision);
    if (body.type === 'set_project') return apply(body.project, body.expectedRevision);
    if (body.type === 'operations') {
      const { project, changes } = applyWorkspaceOperations(doc.project, body.operations);
      return apply(project, body.expectedRevision, true, copy(doc), receipt, changes);
    }
    if (body.type === 'undo' || body.type === 'redo') {
      const draft = copy(doc), from = body.type === 'undo' ? draft.undo : draft.redo, to = body.type === 'undo' ? draft.redo : draft.undo;
      if (!from.length) fail('HISTORY_EMPTY', 'There is no action to undo or redo.');
      const next = from.at(-1); checkedProject(next);
      from.pop(); to.push(copy(doc.project));
      return apply(next, body.expectedRevision, false, draft, receipt, [{ type: body.type }]);
    }
    fail('UNKNOWN_COMMAND', 'Unsupported workspace command.');
  }
  const records = () => [...(doc.run.runId ? [doc.run] : []), ...doc.archive.slice().reverse()];
  const findRun = id => records().find(record => record.runId === id) ?? fail('RUN_NOT_FOUND', 'This run record does not exist.');
  function summary(record) {
    return { runId: record.runId, status: record.status, reportStatus: record.report?.status ?? null, startedAt: record.startedAt, finishedAt: record.finishedAt,
      projectName: record.projectName, propertyMethod: record.propertyMethod, isCurrent: record === doc.run,
      matchesCurrent: record.physicalFingerprint === checkedCurrent().physicalFingerprint, reason: record.reason ?? null,
      hasReport: Boolean(record.report), hasProject: Boolean(record.report?.identity?.projectSnapshot), hasNativeCase: nativeCases.has(record.runId) };
  }
  function startRun(options = {}) {
    const receipt = options.requestId ? replayReceipt(doc.runReceipts, options, 'browser') : null;
    if (receipt?.existing) return { ...state(), operationReceipt: { ...receipt.existing.result, replayed: true } };
    editable(options.expectedRevision);
    const current = state();
    if (!current.canRun) throw Object.assign(new Error('Resolve model issues before running.'), { code: 'CANNOT_RUN', issues: current.issues });
    const draft = copy(doc);
    if (draft.run.runId) draft.archive.push({ ...draft.run, reason: 'NEW_RUN' });
    const project = copy(doc.project), checked = checkedCurrent(), runId = crypto.randomUUID();
    const record = { status: 'running', runId, startedAt: new Date().toISOString(), finishedAt: null,
      contextId, leaseExpiresAt: Date.now() + leaseMs,
      physicalFingerprint: checked.physicalFingerprint, projectName: project.name, propertyMethod: project.propertyMethod };
    const finish = (report, nativeCase) => {
      if (doc.run.runId !== runId || doc.run.status !== 'running') return;
      clearInterval(heartbeat); heartbeat = null;
      if (nativeCase) nativeCases.set(runId, {
        blob: new Blob([Uint8Array.from(atob(nativeCase.base64), character => character.charCodeAt(0))], { type: 'application/octet-stream' }),
        fileName: nativeCase.fileName,
      });
      if (native && report.status === 'PASS') idleWorker = worker;
      else worker.terminate();
      worker = null;
      report.identity = { ...report.identity, runId, physicalFingerprint: checked.physicalFingerprint, projectSnapshot: project, inputSnapshot: checked.model,
        engine: { ...capabilities.engineIdentity, ...report.identity?.engine } };
      if (report.status === 'PASS' && report.result) report.flowsheetBalance ??= buildFlowsheetBalance(checked.model, report.result);
      const finished = { ...record, status: report.status === 'PASS' ? 'completed' : 'error', finishedAt: new Date().toISOString(), report };
      const saved = storage.getItem(workspaceKey), latest = saved ? JSON.parse(saved) : doc;
      if (latest.revision !== doc.revision || latest.run.runId !== runId) {
        latest.archive ??= []; latest.archive.push({ ...finished, reason: 'STALE_RUN_RETURNED' });
        persist(latest); doc = latest; currentValidation = null; return;
      }
      doc.run = finished;
      persist();
    };
    draft.run = record;
    const result = { requestId: options.requestId, runId, revision: draft.revision };
    if (receipt) draft.runReceipts = [...(draft.runReceipts ?? []), { key: receipt.key, signature: receipt.signature, result }].slice(-100);
    const nextWorker = idleWorker ?? workerFactory();
    try { persist(draft); } catch (error) { if (nextWorker !== idleWorker) nextWorker.terminate(); throw error; }
    doc = draft; worker = nextWorker; idleWorker = null;
    if (typeof globalThis.addEventListener === 'function') heartbeat = setInterval(() => {
      if (worker && doc.run.runId === runId) {
        const saved = storage.getItem(workspaceKey), latest = saved ? JSON.parse(saved) : doc;
        if (latest.revision !== doc.revision || latest.run.runId !== runId) { clearInterval(heartbeat); heartbeat = null; return; }
        doc.run.leaseExpiresAt = Date.now() + leaseMs; try { persist(); } catch { /* Final report saving exposes storage errors. */ }
      }
    }, 5000);
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        if (doc.run.runId === runId && doc.run.status === 'running') doc.run.stage = data.stage;
        return;
      }
      if (data.report) finish(data.report, data.nativeCase);
      else finish({ status: 'ENGINE_FAILED', executionState: { message: data.error?.message ?? String(data.error) }, result: null });
    };
    worker.onerror = event => finish({ status: 'ENGINE_FAILED', executionState: { message: event.message }, result: null });
    worker.postMessage({ project, runId, ...(native ? { includeNativeCase: true } : {}) });
    return { ...state(), ...(receipt ? { operationReceipt: { ...result, replayed: false } } : {}) };
  }
  const metadata = record => ({ id: record.id, name: record.name, updatedAt: record.updatedAt, unitCount: record.project.units.length, streamCount: record.project.streams.length });
  const listProjects = () => library.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(metadata);
  function persistAnalysis(kind) { storage.setItem(`${workspaceKey}-${kind}`, JSON.stringify(analysisJobs[kind])); }
  function startAnalysis(kind, body) {
    editable(body.expectedRevision);
    const current = state();
    if (!current.canRun) throw Object.assign(new Error('Resolve model issues before starting analysis.'), { code: 'CANNOT_RUN', issues: current.issues });
    const describe = kind === 'study' ? describeStudy : describeDesignSpec;
    const { candidates, ...description } = describe(doc.project, body.config);
    const project = copy(doc.project), config = copy(body.config), studyId = crypto.randomUUID(), controller = new AbortController();
    const total = kind === 'study' ? config.parameter.values.length : description.maximumEvaluations;
    const job = { studyId, ...description, config, status: 'running', total, completed: 0, rows: [], solution: null, startedAt: new Date().toISOString() };
    analysisJobs[kind] = job; activeAnalysis = { kind, studyId, controller }; persistAnalysis(kind); clearAnalysisFiles();
    const execute = kind === 'study' ? executeStudy : executeDesignSpec;
    const runner = createBrowserRunner(workerFactory, capabilities.engineIdentity);
    const running = execute(project, config, `/browser/${kind}`, { studyId, signal: controller.signal, runner,
      onProgress: row => { job.rows.push(row); job.completed = job.rows.length; persistAnalysis(kind); } });
    const completion = running.then(result => {
      analysisJobs[kind] = { ...result, config, total, completed: result.rows.length }; persistAnalysis(kind);
    }).catch(error => {
      job.status = controller.signal.aborted ? 'cancelled' : 'error'; job.message = error.message; job.solution = null;
      job.finishedAt = new Date().toISOString(); persistAnalysis(kind);
    }).finally(() => { runner.dispose(); activeAnalysis = null; });
    activeAnalysis.completion = completion;
    return copy(job);
  }
  async function dispatch(path, body) {
    if (path === '/api/v3/workspace') return state();
    if (path === '/api/v3/tasks') { const { task } = state(); return { tasks: task ? [task] : [] }; }
    if (path === '/api/v3/command') return command(body);
    if (path === '/api/v3/template') return apply(template(body.template), body.expectedRevision);
    if (path === '/api/v3/project/import') return apply(body);
    if (path === '/api/v3/project/export') return copy(doc.project);
    if (path === '/api/v3/thermo-options') {
      const options = getThermoOptions();
      for (const profile of options) {
        profile.available = capabilities.propertyMethods.includes(profile.id);
        if (profile.available) {
          const allowed = methodCompounds(profile.id);
          profile.compounds = profile.compounds.filter(id => allowed.has(id));
          if (profile.availableCompounds) profile.availableCompounds = profile.availableCompounds.filter(id => allowed.has(id));
          if (!native) {
            profile.label = 'Methane / ethane / propane · Peng–Robinson';
            profile.description = 'Browser beta: local Peng–Robinson calculations for methane, ethane and propane. No native DWSIM solver or file reopening.';
          }
        } else {
          profile.label += ' · Browser engine pending';
          profile.description = `${profile.description ?? ''} This property method is not available in the current browser engine.`.trim();
        }
      }
      return { options, catalog: getCompoundCatalog(), metadata: getCompoundMetadata() };
    }
    if (path === '/api/v3/thermo') {
      const profile = getThermoOptions().find(option => option.id === body.propertyMethod);
      if (!capabilities.propertyMethods.includes(body.propertyMethod)) fail('BROWSER_SCOPE', 'This property method is unavailable in the current browser engine.');
      const compounds = body.compounds ?? doc.project.compounds;
      const allowed = methodCompounds(body.propertyMethod);
      if (!Array.isArray(compounds) || !compounds.length || new Set(compounds).size !== compounds.length || compounds.some(compound => !allowed.has(compound)))
        fail('BROWSER_SCOPE', 'Select compounds supported by this property method in the browser engine.');
      return apply(applyThermoProfile(doc.project, profile, compounds), body.expectedRevision);
    }
    if (path === '/api/v3/run') return startRun(body);
    if (path === '/api/v3/study/options') return getStudyOptions(doc.project);
    if (path === '/api/v3/study' || path === '/api/v3/design-spec') {
      const kind = path.split('/').at(-1);
      return body === undefined ? copy(analysisJobs[kind]) : startAnalysis(kind, body);
    }
    if (path === '/api/v3/study/cancel' || path === '/api/v3/design-spec/cancel') {
      const kind = path.split('/').at(-2), job = analysisJobs[kind];
      if (activeAnalysis?.kind !== kind || body.studyId !== activeAnalysis.studyId) fail('STUDY_NOT_ACTIVE', 'This analysis is not active.');
      job.status = 'cancelling'; job.solution = null; activeAnalysis.controller.abort(); persistAnalysis(kind);
      return copy(job);
    }
    if (path === '/api/v3/design-spec/apply') {
      editable(body.expectedRevision);
      const job = analysisJobs['design-spec'];
      if (!job || job.studyId !== body.studyId || job.status !== 'completed' || !job.solution) fail('DESIGN_SOLUTION_UNAVAILABLE', 'This design specification has no converged solution to apply.');
      if (job.basePhysicalFingerprint !== state().physicalFingerprint) fail('DESIGN_PROJECT_CHANGED', 'Physical inputs changed. Solve the design specification again.');
      const project = copy(doc.project); project.units.find(unit => unit.id === job.parameter.unitId).spec[job.parameter.field] = job.solution.inputValue;
      project.units.find(unit => unit.id === job.parameter.unitId).provenance = 'Browser design specification solution';
      return apply(project, body.expectedRevision);
    }
    if (path === '/api/v3/run/cancel') {
      if (activeAnalysis?.studyId === body.runId) {
        const job = analysisJobs[activeAnalysis.kind]; job.status = 'cancelling'; job.solution = null;
        activeAnalysis.controller.abort(); persistAnalysis(activeAnalysis.kind); return state();
      }
      if (!worker || body.runId !== doc.run.runId) fail('RUN_NOT_ACTIVE', doc.run.status === 'running' ? 'This run belongs to another browser page. Cancel it in that page.' : 'This browser calculation is not active.');
      clearInterval(heartbeat); heartbeat = null;
      worker.terminate(); worker = null;
      const cancelled = { ...doc.run, status: 'cancelled', finishedAt: new Date().toISOString(), report: { status: 'ENGINE_CANCELLED', executionState: { message: 'Browser calculation cancelled.' }, result: null,
        identity: { runId: doc.run.runId, physicalFingerprint: doc.run.physicalFingerprint, projectSnapshot: copy(doc.project), engine: capabilities.engineIdentity } } };
      const saved = storage.getItem(workspaceKey), latest = saved ? JSON.parse(saved) : doc;
      if (latest.revision !== doc.revision || latest.run.runId !== body.runId) {
        latest.archive ??= []; latest.archive.push({ ...cancelled, reason: 'STALE_RUN_CANCELLED' }); doc = latest; currentValidation = null;
      } else doc.run = cancelled;
      persist(); return state();
    }
    if (path === '/api/v3/projects') return { projects: listProjects() };
    if (path === '/api/v3/projects/save') {
      editable();
      const project = { ...copy(doc.project), name: body.name };
      checkedProject(project);
      const index = body.id === undefined ? -1 : library.findIndex(record => record.id === body.id);
      if (body.id !== undefined && index < 0) fail('PROJECT_NOT_FOUND', 'This saved project does not exist.');
      const record = { id: body.id ?? crypto.randomUUID(), name: project.name, project, updatedAt: new Date().toISOString() };
      if (index < 0) library.push(record); else library[index] = record;
      storage.setItem(libraryKey, JSON.stringify(library)); return { saved: metadata(record), projects: listProjects() };
    }
    if (path === '/api/v3/projects/open') {
      const record = library.find(item => item.id === body.id);
      if (!record) fail('PROJECT_NOT_FOUND', 'This saved project does not exist.');
      return apply(record.project, body.expectedRevision);
    }
    if (path === '/api/v3/runs') return { runs: records().map(summary) };
    if (path === '/api/v3/runs/restore') {
      const project = findRun(body.runId).report?.identity?.projectSnapshot;
      if (!project) fail('RUN_PROJECT_UNAVAILABLE', 'This run has no project snapshot.');
      return apply(project, body.expectedRevision);
    }
    const nativePath = path.match(/^\/api\/v3\/runs\/([^/]+)\/native$/);
    if (nativePath) {
      const runId = decodeURIComponent(nativePath[1]); findRun(runId);
      if (!nativeCases.has(runId)) fail('NATIVE_CASE_UNAVAILABLE', 'Native files are available only in the browser tab that ran the project. Run it again to download.');
      return nativeCases.get(runId);
    }
    const runPath = path.match(/^\/api\/v3\/runs\/([^/]+)$/);
    if (runPath) {
      const record = findRun(decodeURIComponent(runPath[1])), item = summary(record);
      return copy({ runId: record.runId, status: record.status, report: record.report ?? null, isCurrent: item.isCurrent, matchesCurrent: item.matchesCurrent, reason: item.reason });
    }
    if (path === '/api/v3/balance') {
      const current = state(), report = current.run.report;
      if (current.run.status !== 'completed' || report?.status !== 'PASS' || report.identity.physicalFingerprint !== current.physicalFingerprint)
        fail('BALANCE_UNAVAILABLE', 'Run and validate the current flowsheet before viewing balances.');
      return { runId: current.run.runId, physicalFingerprint: current.physicalFingerprint, balance: report.flowsheetBalance };
    }
    fail('BROWSER_UNAVAILABLE', `This feature is unavailable in browser beta: ${path}`);
  }
  async function request(path, body) {
    const operate = () => {
      // Refresh another page's saved inputs before checking expectedRevision.
      // Web Locks serializes read/check/save across live pages on this origin.
      if (!worker && !activeAnalysis) {
        const saved = storage.getItem(workspaceKey);
        if (saved && saved !== lastSaved) {
          const latest = JSON.parse(saved);
          const changed = latest.revision !== doc.revision;
          if (changed) checkedProject(latest.project);
          latest.archive ??= doc.archive; doc = latest; if (changed) currentValidation = null; lastSaved = saved;
        }
        if (doc.run.contextId && doc.run.contextId !== contextId && ['running', 'cancelling'].includes(doc.run.status) && doc.run.leaseExpiresAt <= Date.now()) {
          doc.archive.push({ ...doc.run, status: 'interrupted', reason: 'BROWSER_CONTEXT_LOST' }); doc.run = { status: 'idle', runId: null }; persist();
        }
      }
      return dispatch(path, body);
    };
    return globalThis.navigator?.locks ? navigator.locks.request(`${workspaceKey}-edit`, operate) : operate();
  }
  globalThis.addEventListener?.('pagehide', () => {
    if (!worker) return;
    clearInterval(heartbeat); heartbeat = null; worker.terminate(); worker = null;
    const saved = storage.getItem(workspaceKey), latest = saved ? JSON.parse(saved) : doc;
    if (latest.revision !== doc.revision || latest.run.runId !== doc.run.runId) return;
    doc.archive.push({ ...doc.run, status: 'interrupted', reason: 'BROWSER_RELOAD' }); doc.run = { status: 'idle', runId: null };
    try { persist(); } catch { /* Lease expiration permits recovery after a crash or unsaved close. */ }
  });
  persist(); for (const kind of Object.keys(analysisJobs)) persistAnalysis(kind);
  return { request, getState: state, waitForAnalysis: () => activeAnalysis?.completion ?? Promise.resolve() };
}

if (typeof document !== 'undefined' && document.querySelector('#flowsheet')) {
  const url = new URL(location.href);
  const nickelRoute = url.searchParams.get('nickel');
  if (['ASC','MVR'].includes(nickelRoute)) {
    const { mount } = await import('./nickel/studio.js');
    globalThis.auraNickelStudio = mount(nickelRoute);
  } else {
  const runtime = createBrowserRuntime();
  if (url.searchParams.has('template')) { url.searchParams.delete('template'); history.replaceState(null, '', url); }
  globalThis.auraBrowserCapabilities = browserCapabilities;
  globalThis.auraRequest = runtime.request;
  const { createBrowserAITools } = await import('./browser-ai-tools.js');
  globalThis.auraAI = createBrowserAITools({ request: runtime.request, capabilities: browserCapabilities });
  document.querySelector('#browser-external-ai').hidden = false;
  }
  await import('./workbench.js?v=ni1');
}
