const status = (code, label, tone) => ({ code, label, tone });

export function unitStatus(state, unit) {
  const run = state.run;
  if (run?.status === 'queued') return status('queued', 'Queued', 'info');
  if (run?.status === 'cancelling') return status('cancelling', 'Cancelling', 'info');
  if (run?.status === 'cancelled') return status('cancelled', 'Cancelled', 'muted');
  if (state.workerBusy || run?.status === 'running' || run?.status === 'queued')
    return status('calculating', 'Running', 'info');
  if (state.issues.some(issue => issue.unitId === unit.id || issue.unitIds?.includes(unit.id)))
    return status('incomplete', 'Incomplete', 'warning');
  if (run?.status === 'error') return status('failed', 'Run failed', 'error');
  if (run?.status !== 'completed') return status('ready', 'Ready', 'muted');

  const report = run.report;
  if (report?.identity?.physicalFingerprint && report.identity.physicalFingerprint !== state.physicalFingerprint)
    return status('ready', 'Ready', 'muted');
  if (report?.status !== 'PASS') return status('failed', 'Run failed', 'error');
  const result = report.result?.units?.[unit.id];
  if (result?.calculated === true) return status('calculated', 'Calculated', 'success');
  if (result?.calculated === false && (unit.type === 'feed' || unit.type === 'product')) {
    const edge = state.project.streams.find(stream => unit.type === 'feed'
      ? stream.source.unitId === unit.id : stream.target.unitId === unit.id);
    if (report.result.streams?.[edge?.id]?.massFlowKgPerS === 0)
      return status('zero-flow', 'Zero flow', 'muted');
  }
  return status('failed', 'Incomplete', 'error');
}
