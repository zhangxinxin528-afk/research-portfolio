import { randomUUID } from './browser-hash.js';
import { mkdir, stat, writeFile } from '../browser-analysis.js';
import { join, resolve } from '../browser-analysis.js';
import { describeStudy, StudyError } from './study.js';
import { executeGenericCase } from '../browser-analysis.js';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DesignSpecError extends Error {
  constructor(code, message, issues = []) { super(message); Object.assign(this, { code, status: 422, issues }); }
}

export function describeDesignSpec(project, config) {
  const { lower, upper } = config?.parameter ?? {};
  if (!finite(lower) || !finite(upper) || lower >= upper)
    throw new DesignSpecError('INVALID_DESIGN_BOUNDS', 'Parameter bounds must be finite numbers, with the lower bound below the upper bound.');
  if (!finite(config.target)) throw new DesignSpecError('INVALID_DESIGN_TARGET', 'The target must be a finite number.');
  if (!finite(config.tolerance) || config.tolerance <= 0)
    throw new DesignSpecError('INVALID_DESIGN_TOLERANCE', 'Absolute target tolerance must be a positive finite number in the target metric units.');
  if (!Number.isInteger(config.maximumIterations) || config.maximumIterations < 1 || config.maximumIterations > 40)
    throw new DesignSpecError('INVALID_DESIGN_ITERATIONS', 'Maximum bisection iterations must be an integer from 1 to 40, excluding up to two endpoint evaluations.');
  let checked;
  try {
    checked = describeStudy(project, { parameter: { unitId: config.parameter.unitId, field: config.parameter.field, values: [lower, upper] }, metric: config.metric });
  } catch (error) {
    if (error instanceof StudyError) throw new DesignSpecError('INVALID_DESIGN_INPUT', error.message, error.issues);
    throw error;
  }
  const { values, ...parameter } = checked.parameter;
  return { ...checked, parameter: { ...parameter, lower, upper }, target: config.target, tolerance: config.tolerance,
    maximumIterations: config.maximumIterations, maximumEvaluations: config.maximumIterations + 2 };
}

/** Bounded bisection of independent solver runs; never publishes an interpolated result. */
export async function executeDesignSpec(project, config, root, options = {}) {
  const { candidates, ...description } = describeDesignSpec(project, config);
  const snapshot = structuredClone(project), studyId = options.studyId ?? randomUUID();
  if (typeof studyId !== 'string' || !uuid.test(studyId)) throw new DesignSpecError('INVALID_DESIGN_ID', 'The design specification ID must be a UUID.');
  const studyDir = join(resolve(root), studyId);
  await mkdir(studyDir, { recursive: true });
  const result = { studyId, status: 'running', ...description, rows: [], solution: null, message: null,
    startedAt: new Date().toISOString(), finishedAt: null };
  const runner = options.runner ?? executeGenericCase;
  const persist = () => writeFile(join(studyDir, 'design-spec.json'), JSON.stringify(result, null, 2));
  await persist();

  async function evaluate(candidate, inputValue, stage, iteration) {
    const runId = randomUUID(), runDir = join(studyDir, runId);
    const inputPath = join(runDir, 'input.json'), reportPath = join(runDir, 'report.json');
    const input = structuredClone(candidate.project);
    input.units.find(unit => unit.id === description.parameter.unitId).provenance = 'Design specification input';
    await mkdir(runDir); await writeFile(inputPath, JSON.stringify(input, null, 2));
    let report;
    try { report = await runner(structuredClone(input), runDir, { ...options.engineOptions, runId, signal: options.signal }); }
    catch (error) {
      report = { status: 'ENGINE_FAILED', executionState: { message: error.message }, result: null,
        identity: { runId, physicalFingerprint: candidate.physicalFingerprint, projectSnapshot: input } };
    }
    if (options.signal?.aborted) report = { ...report, status: 'ENGINE_CANCELLED', result: null, flowsheetBalance: null,
      executionState: { status: 'cancelled', message: 'Calculation cancelled.' } };
    await writeFile(reportPath, JSON.stringify(report, null, 2));
    const value = report.status === 'PASS' && !report.resultStale ? report.result?.[description.metric.collection]?.[description.metric.id]?.[description.metric.field] : null;
    const metricValue = finite(value) ? value : null;
    const residual = metricValue === null || !finite(metricValue - description.target) ? null : metricValue - description.target;
    const failedChecks = report.checkState?.checks?.filter(check => check.status !== 'PASS').map(check => check.name) ?? [];
    const message = report.status === 'PASS' ? (residual === null ? 'The target metric or residual is unavailable. The solve has stopped.' : null)
      : report.executionState?.message ?? (failedChecks.length ? `Checks failed: ${failedChecks.join('、')}` : 'This case failed the solver or engineering checks. The solve has stopped.');
    let nativePath = join(runDir, 'case.dwxmz');
    try { if (!(await stat(nativePath)).isFile()) nativePath = null; }
    catch (error) { if (error.code === 'ENOENT') nativePath = null; else throw error; }
    const row = { index: result.rows.length, stage, iteration, inputValue, metricValue: residual === null ? null : metricValue, residual,
      status: report.status, message, runId, physicalFingerprint: candidate.physicalFingerprint, runDir, inputPath, reportPath, nativePath, report };
    result.rows.push(row); await persist();
    if (options.onProgress) await options.onProgress(structuredClone(row), row.index, description.maximumEvaluations);
    return row;
  }
  async function finish(status, message, row) {
    if (options.signal?.aborted) { status = 'cancelled'; message = 'Solve cancelled. Calculation points are retained; no converged solution is published.'; row = null; }
    result.status = status; result.message = message; result.finishedAt = new Date().toISOString();
    if (row) { const { report, ...solution } = row; result.solution = structuredClone(solution); }
    await persist(); return result;
  }
  const failed = row => row.status !== 'PASS' || row.residual === null;
  const solved = row => !failed(row) && Math.abs(row.residual) <= description.tolerance;

  if (options.signal?.aborted) return finish('cancelled', 'Solve cancelled.');
  let lower = await evaluate(candidates[0], description.parameter.lower, 'lower', 0);
  if (options.signal?.aborted) return finish('cancelled');
  if (failed(lower)) return finish('failed', lower.message);
  if (solved(lower)) return finish('completed', 'The lower parameter bound meets the absolute target tolerance.', lower);
  let upper = await evaluate(candidates[1], description.parameter.upper, 'upper', 0);
  if (options.signal?.aborted) return finish('cancelled');
  if (failed(upper)) return finish('failed', upper.message);
  if (solved(upper)) return finish('completed', 'The upper parameter bound meets the absolute target tolerance.', upper);
  if (Math.sign(lower.residual) === Math.sign(upper.residual))
    return finish('unbracketed', 'The endpoint residuals have the same sign and do not bracket a root. Adjust the bounds or target; a solution may still exist within the interval.');

  for (let iteration = 1; iteration <= description.maximumIterations; iteration++) {
    if (options.signal?.aborted) return finish('cancelled');
    const inputValue = lower.inputValue / 2 + upper.inputValue / 2;
    if (inputValue === lower.inputValue || inputValue === upper.inputValue)
      return finish('not_converged', 'The parameter interval has reached numerical resolution, but the target residual exceeds tolerance.');
    const candidate = describeStudy(snapshot, { parameter: { unitId: description.parameter.unitId, field: description.parameter.field, values: [inputValue] }, metric: description.metric }).candidates[0];
    const row = await evaluate(candidate, inputValue, 'bisect', iteration);
    if (failed(row)) return finish('failed', row.message);
    if (solved(row)) return finish('completed', 'The calculated case meets the absolute target tolerance.', row);
    if (Math.sign(row.residual) === Math.sign(lower.residual)) lower = row;
    else upper = row;
  }
  return finish('not_converged', 'Maximum bisection iterations reached without a calculated case meeting the absolute target tolerance.');
}
