import { randomUUID } from './browser-hash.js';
import { mkdir, stat, writeFile } from '../browser-analysis.js';
import { join, resolve } from '../browser-analysis.js';
import { validateProject } from './model.js';
import { executeGenericCase } from '../browser-analysis.js';

const parameters = {
  heater: { outletTemperatureK: ['Outlet temperature', 'K', 'outlet_temperature'], heatDutyW: ['Heat duty', 'W', 'heat_duty'] },
  heat_exchanger: { heatDutyW: ['Exchanger heat duty', 'W', 'heat_duty'], hotOutletTemperatureK: ['Hot-side outlet temperature', 'K', 'hot_outlet_temperature'] },
  pump: { outletPressurePa: ['Outlet absolute pressure', 'Pa', 'outlet_pressure'], pressureIncreasePa: ['Pressure increase', 'Pa', 'pressure_increase'] },
  valve: { outletPressurePa: ['Outlet absolute pressure', 'Pa', 'outlet_pressure'], pressureDropPa: ['Pressure drop', 'Pa', 'pressure_drop'] },
  splitter: { splitFraction: ['Outlet 1 split fraction', '1'] },
  conversion_reactor: { conversionPercent: ['Base reactant conversion', '%'] },
  pfr: { volumeM3: ['Reactor volume', 'm³'], pressureDropPa: ['Pressure drop', 'Pa'], outletTemperatureK: ['Outlet temperature', 'K', 'outlet-temperature'] },
  cstr: { volumeM3: ['Reactor volume', 'm³'], pressureDropPa: ['Pressure drop', 'Pa'] },
  equilibrium_reactor: { pressureDropPa: ['Pressure drop', 'Pa'], outletTemperatureK: ['Outlet temperature', 'K', 'outlet-temperature'] },
  gibbs_reactor: { pressureDropPa: ['Pressure drop', 'Pa'], outletTemperatureK: ['Outlet temperature', 'K', 'outlet-temperature'] },
  distillation_column: { refluxRatio: ['Reflux ratio', '1'], bottomsMolarFlowMolPerS: ['Bottoms flow', 'mol/s'] },
  compressor: { outletPressurePa: ['Outlet absolute pressure', 'Pa'], efficiencyPercent: ['Isentropic efficiency', '%'] },
  expander: { outletPressurePa: ['Outlet absolute pressure', 'Pa'], efficiencyPercent: ['Isentropic efficiency', '%'] },
};
const streamMetrics = { temperatureK: ['Temperature', 'K'], pressurePa: ['Absolute pressure', 'Pa'], massFlowKgPerS: ['Mass flow', 'kg/s'], vaporMoleFraction: ['Vapor mole fraction', 'mol/mol'], enthalpyKJPerKg: ['Specific enthalpy', 'kJ/kg'] };
const unitMetricFields = { heater: ['heatDutyKW'], flash: ['heatDutyKW'], heat_exchanger: ['heatDutyKW'], conversion_reactor: ['heatDutyKW'], pfr: ['heatDutyKW'], cstr: ['heatDutyKW', 'residenceTimeSeconds'], equilibrium_reactor: ['heatDutyKW'], gibbs_reactor: ['heatDutyKW'], distillation_column: ['heatDutyKW', 'condenserDutyKW', 'reboilerDutyKW'], pump: ['powerKW'], compressor: ['powerKW'], expander: ['powerKW'] };
const unitMetrics = { heatDutyKW: ['Heat duty', 'kW'], powerKW: ['Shaft power', 'kW'], condenserDutyKW: ['Condenser duty', 'kW'], reboilerDutyKW: ['Reboiler duty', 'kW'], residenceTimeSeconds: ['Vapor residence time', 's'] };
const finite = value => typeof value === 'number' && Number.isFinite(value);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class StudyError extends Error {
  constructor(code, message, issues = []) { super(message); Object.assign(this, { code, status: 422, issues }); }
}

export function getStudyOptions(project) {
  const vaporSet = unit => {
    const ids = project.reactionSets?.find(set => set.id === unit.spec.reactionSetId)?.reactionIds ?? [];
    return ids.length > 0 && ids.every(id => project.reactions?.some(reaction => reaction.id === id && reaction.phase === 'vapor'));
  };
  return {
    parameters: project.units.flatMap(unit => Object.entries(parameters[unit.type] ?? {})
      .filter(([field, [, , mode]]) => (!mode || unit.spec.mode === mode) && finite(unit.spec[field]))
      .map(([field, [label, measure]]) => ({ unitId: unit.id, tag: unit.tag, type: unit.type, field, label, unit: measure, value: unit.spec[field] }))),
    metrics: [
      ...project.streams.flatMap(stream => Object.entries(streamMetrics).map(([field, [label, unit]]) => ({ collection: 'streams', id: stream.id, tag: stream.tag, field, label, unit }))),
      ...project.units.flatMap(unit => (unitMetricFields[unit.type] ?? []).filter(field => field !== 'residenceTimeSeconds' || vaporSet(unit))
        .map(field => ({ collection: 'units', id: unit.id, tag: unit.tag, field, label: unitMetrics[field][0], unit: unitMetrics[field][1] }))),
    ],
  };
}

/** Validate every candidate before creating files or running the engine. Values are in the stated SI units. */
export function describeStudy(project, config) {
  const base = validateProject(project);
  if (!base.ok || !base.canRun) throw new StudyError('INVALID_STUDY_PROJECT', 'A sensitivity study requires a valid project with complete specifications and connections.', base.issues);
  const available = getStudyOptions(project);
  const parameter = available.parameters.find(item => item.unitId === config?.parameter?.unitId && item.field === config?.parameter?.field);
  if (!parameter) throw new StudyError('INVALID_STUDY_PARAMETER', 'Select a scalar study parameter supported by the current equipment mode.');
  const metric = available.metrics.find(item => item.collection === config?.metric?.collection && item.id === config?.metric?.id && item.field === config?.metric?.field);
  if (!metric) throw new StudyError('INVALID_STUDY_METRIC', 'Select a valid stream temperature, pressure, flow, vapor fraction or enthalpy, or equipment power, heat duty or vapor residence time.');
  const values = config.parameter.values;
  if (!Array.isArray(values) || values.length < 1 || values.length > 20 || !values.every(finite))
    throw new StudyError('INVALID_STUDY_VALUES', 'Provide 1–20 finite study values in the selected parameter units.');
  const candidates = values.map((value, index) => {
    const candidate = structuredClone(project), unit = candidate.units.find(item => item.id === parameter.unitId);
    unit.spec[parameter.field] = value; unit.provenance = 'Sensitivity study input';
    const checked = validateProject(candidate);
    if (!checked.ok || !checked.canRun) throw new StudyError('INVALID_STUDY_POINT', `Study point ${index + 1}, ${value} ${parameter.unit}, does not satisfy the model requirements.`, checked.issues);
    return { project: candidate, physicalFingerprint: checked.physicalFingerprint };
  });
  return { projectName: project.name, basePhysicalFingerprint: base.physicalFingerprint,
    parameter: { ...parameter, values: [...values] }, metric: { ...metric }, candidates };
}

export const validateStudyConfig = describeStudy;

/** Run isolated copies sequentially. Never imports a point back into the active workspace. */
export async function executeStudy(project, config, dir, options = {}) {
  const { candidates, ...description } = describeStudy(project, config);
  const studyId = options.studyId ?? randomUUID();
  if (typeof studyId !== 'string' || !uuid.test(studyId)) throw new StudyError('INVALID_STUDY_ID', 'The sensitivity study ID must be a UUID.');
  const studyDir = join(resolve(dir), studyId);
  await mkdir(studyDir, { recursive: true });
  const study = { studyId, status: 'running', ...description, startedAt: new Date().toISOString(), finishedAt: null, rows: [] };
  const runner = options.runner ?? executeGenericCase;
  const persist = () => writeFile(join(studyDir, 'study.json'), JSON.stringify(study, null, 2));
  await persist();
  for (const [index, candidate] of candidates.entries()) {
    if (options.signal?.aborted) break;
    const runId = randomUUID(), runDir = join(studyDir, runId), reportPath = join(runDir, 'report.json');
    await mkdir(runDir);
    let report;
    try { report = await runner(structuredClone(candidate.project), runDir, { ...options.engineOptions, runId, signal: options.signal }); }
    catch (error) {
      report = { status: 'ENGINE_FAILED', executionState: { message: error.message }, result: null,
        identity: { runId, physicalFingerprint: candidate.physicalFingerprint, projectSnapshot: candidate.project } };
    }
    if (options.signal?.aborted) report = { ...report, status: 'ENGINE_CANCELLED', result: null, flowsheetBalance: null,
      executionState: { status: 'cancelled', message: 'Calculation cancelled.' } };
    await writeFile(reportPath, JSON.stringify(report, null, 2));
    const metric = report.status === 'PASS' && !report.resultStale ? report.result?.[description.metric.collection]?.[description.metric.id]?.[description.metric.field] : null;
    const metricValue = finite(metric) ? metric : null;
    const failedChecks = report.checkState?.checks?.filter(check => check.status !== 'PASS').map(check => check.name) ?? [];
    const message = report.status === 'PASS' ? (metricValue === null ? 'The report contains no valid readback for the target metric.' : null)
      : report.executionState?.message ?? (failedChecks.length ? `Checks failed: ${failedChecks.join('、')}` : 'This study point failed the solver or engineering checks.');
    let nativePath = join(runDir, 'case.dwxmz');
    try { if (!(await stat(nativePath)).isFile()) nativePath = null; }
    catch (error) { if (error.code === 'ENOENT') nativePath = null; else throw error; }
    const row = { index, inputValue: description.parameter.values[index], runId, physicalFingerprint: candidate.physicalFingerprint,
      status: report.status, message, metricValue, runDir, reportPath, nativePath, report };
    study.rows.push(row); await persist();
    if (options.onProgress) await options.onProgress(structuredClone(row), index, candidates.length);
    if (options.signal?.aborted) break;
  }
  const passed = study.rows.filter(row => row.status === 'PASS' && row.metricValue !== null).length;
  study.status = options.signal?.aborted ? 'cancelled' : passed === candidates.length ? 'completed' : passed ? 'partial' : 'failed';
  if (study.status === 'cancelled') study.message = 'Study cancelled. Completed points have been retained.';
  study.finishedAt = new Date().toISOString(); await persist();
  return study;
}
