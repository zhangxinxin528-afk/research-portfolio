const RESIDUAL_FIELDS = ['temperatureK', 'pressurePa', 'massFlowKgPerS'];
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;

export function columnFailureResiduals(text) {
  const line = text.match(/COLUMN_NOT_CONVERGED ([^\r\n]+)/)?.[1];
  if (!line) return null;
  return Object.fromEntries([...line.matchAll(/(method|iterations|evaluations|energyStage|energyResidualKW|materialStage|materialResidualMolPerS|equilibriumStage|equilibriumResidualMolPerS|minimumVaporStage|minimumVaporMolPerS)=([A-Za-z]+(?:-[A-Za-z]+)*|[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)]
    .map(([, key, value]) => [key, key === 'method' ? value : Number(value)]));
}

export function describeSolverFailure(errors) {
  const text = errors.join('\n');
  const residuals = columnFailureResiduals(text);
  if (residuals) return `Column did not converge (${residuals.method}). Largest stage energy residual: ${residuals.energyResidualKW} kW at stage ${residuals.energyStage}. Review feed enthalpy, reflux, product specifications and initial estimates. No converged result is available.`;
  const column = text.match(/unit:([A-Za-z][A-Za-z0-9_-]*):\s*DCErrorStillHigh/);
  return column ? `Column ${column[1]} did not converge. Review feed temperature and phase, reflux, product flow and pressure. No converged result is available.` : text;
}

export function classifyRunFailure(report) {
  if (!report || report.status === 'PASS') return null;
  const execution = report.executionState ?? {};
  const text = [execution.message, ...(execution.solver?.errors ?? [])].filter(Boolean).join('\n');
  const failure = (category, label, nextStep, rootCauseEstablished = false) => ({ category, label, nextStep, rootCauseEstablished });
  if (report.status === 'ENGINE_CANCELLED' || execution.status === 'cancelled')
    return failure('cancelled', 'Calculation cancelled', 'Run again when ready. Cancellation does not establish convergence or infeasibility.');
  if (report.status === 'ENGINE_TIMEOUT')
    return failure('execution-timeout', 'Execution timeout', 'Inspect the last equipment and residuals. A time limit does not prove the model is infeasible.');
  if (report.status === 'INVALID_INPUT') {
    const issues = report.inputState?.issues ?? [];
    const propertyData = issues.length > 0 && issues.every(issue => issue.path?.startsWith('thermo') ||
      ['MISSING_THERMO', 'METHOD_COMPOUNDS', 'PR_ASYMMETRIC_PARAMETER', 'PR_TEMPERATURE_DOMAIN', 'NRTL_TEMPERATURE_DOMAIN', 'UNIFAC_GROUPS', 'UNIFAC_INTERACTION'].includes(issue.code));
    return propertyData
      ? failure('property-data', 'Property data or range issue', 'Review the reported compound coverage, parameter sources, conflicts and temperature ranges.', true)
      : failure('input-validation', 'Input validation failed', 'Correct the reported specifications or connections before calculating.', true);
  }
  if (/\b(?:PR|NRTL)_TEMPERATURE_DOMAIN\b/.test(text))
    return failure('property-data', 'Property data or range issue', 'Review the reported compound coverage, parameter sources, conflicts and temperature ranges.', true);
  if (/Error calculating (?:bubble|dew) point temperature/i.test(text))
    return failure('property-calculation', 'Property calculation failed', 'Inspect the reported pressure, composition and property method. A failed phase calculation does not prove a bad parameter set or an infeasible flowsheet.');
  if (/COLUMN_NOT_CONVERGED|DCErrorStillHigh/.test(text)) {
    const columnResiduals = columnFailureResiduals(text);
    return { ...failure('numerical-nonconvergence', 'Numerical nonconvergence', 'Inspect the stage residuals, feed enthalpy and product specifications. The root cause is unresolved; no converged result is available.'),
      ...(columnResiduals ? { columnResiduals } : {}) };
  }
  if (report.status === 'CHECK_FAILED')
    return failure('result-verification', 'Result verification failed', 'Inspect the failed physical and save/reopen checks. Solver completion alone is insufficient.');
  return failure('engine-error', 'Engine execution failed', 'Inspect the original error and equipment location. This error has no established physical cause.');
}

export function buildRunDiagnostics(model, { errors = [], units = {}, checks = [], report } = {}) {
  const references = [
    ...model.units.map(unit => ({ unitId: unit.id })),
    ...model.streams.map(stream => ({ streamId: stream.id })),
  ];
  const issues = [];
  for (const message of errors) {
    const tags = [...message.matchAll(/\b(unit|stream):([A-Za-z][A-Za-z0-9_-]*)/g)]
      .map(([, kind, id]) => ({ [`${kind}Id`]: id }))
      .filter(ref => references.some(known => known.unitId === ref.unitId && known.streamId === ref.streamId));
    const located = tags.filter((ref, index) => tags.findIndex(other => other.unitId === ref.unitId && other.streamId === ref.streamId) === index);
    const columnResiduals = columnFailureResiduals(message);
    for (const ref of located.length ? located : [{}]) issues.push({ message, ...ref, ...(columnResiduals ? { columnResiduals } : {}) });
  }
  for (const check of checks.filter(check => check.status !== 'PASS')) {
    const located = references.filter(ref => check.name.startsWith(`${ref.unitId ?? ref.streamId}.`));
    for (const ref of located.length ? located : [{}]) issues.push({ message: check.name, check: check.name, status: check.status, ...ref });
  }
  const recycle = model.units.filter(unit => unit.type === 'recycle').map(unit => {
    const state = units[unit.id];
    const residuals = Object.fromEntries(RESIDUAL_FIELDS.map(key => [key, number(state?.residuals?.[key])]));
    const tolerances = Object.fromEntries(RESIDUAL_FIELDS.map(key => [key, number(state?.tolerances?.[key])]));
    const normalizedResiduals = Object.fromEntries(RESIDUAL_FIELDS.map(key => [key,
      residuals[key] !== null && tolerances[key] > 0 ? number(Math.abs(residuals[key]) / tolerances[key]) : null]));
    return { unitId: unit.id, converged: state?.converged ?? null, iterations: number(state?.iterationsTaken),
      maximumIterations: number(state?.maximumIterations), residuals, tolerances, normalizedResiduals };
  });
  const failure = classifyRunFailure(report);
  if (failure?.category === 'result-verification' && recycle.length && checks.some(check => check.status === 'FAIL' && check.name.includes('.reopen.')))
    failure.nextStep = 'Review recycle tolerances and saved-state compositions. Tighten numerical convergence and rerun while preserving the physical inputs; inspect the original failed checks if the mismatch remains.';
  return { issues, recycle, failure };
}

export function columnFailureRows(residuals) {
  const rows = [];
  if (residuals.method) rows.push(['Solver', residuals.method]);
  for (const [label, field] of [['Iterations', 'iterations'], ['Residual evaluations', 'evaluations']])
    if (Number.isFinite(residuals[field])) rows.push([label, String(residuals[field])]);
  for (const [label, field, stage] of [
    ['Energy residual / kW · Stage', 'energyResidualKW', 'energyStage'],
    ['Material residual / mol/s · Stage', 'materialResidualMolPerS', 'materialStage'],
    ['Equilibrium residual / mol/s · Stage', 'equilibriumResidualMolPerS', 'equilibriumStage'],
    ['Minimum vapor flow / mol/s · Stage', 'minimumVaporMolPerS', 'minimumVaporStage'],
  ]) if (Number.isFinite(residuals[field])) rows.push([label, `${residuals[field].toExponential(3)} · ${Number.isFinite(residuals[stage]) ? residuals[stage] : '—'}`]);
  return rows;
}
