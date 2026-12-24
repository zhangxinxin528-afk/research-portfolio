import { compareReports } from './workbench-comparison.js';

const $ = (selector) => document.querySelector(selector);
const node = (tag, className, text) => { const element = document.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; };
const time = (value) => value == null ? 'Not recorded' : new Date(value).toLocaleString('en-US');
const valueText = (value) => value == null ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);
const statusText = (run) => ({ PASS: 'Passed', CHECK_FAILED: 'Checks failed', ENGINE_FAILED: 'Engine failed', ENGINE_CANCELLED: 'Cancelled', ENGINE_TIMEOUT: 'Run timed out', INVALID_INPUT: 'Invalid input', completed: 'Completed', error: 'Failed', interrupted: 'Interrupted', running: 'Running', queued: 'Queued', cancelling: 'Cancelling', cancelled: 'Cancelled', idle: 'Not run' })[run.reportStatus || run.status] || run.reportStatus || run.status;
const reasonText = (reason) => {
  const label = { SERVER_RESTART: 'Server restarted; run interrupted', PHYSICAL_EDIT: 'Physical inputs changed; results archived', ENGINE_CHANGED: 'Calculation engine changed; run again', NEW_RUN: 'New run started; previous run archived', STALE_RUN_RETURNED: 'Earlier run returned; current workspace preserved' }[reason];
  return label ? `${label} (${reason})` : reason;
};
const option = (value, label) => { const element = node('option', '', label); element.value = value; return element; };
const downloadReport = (runId, report) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  const link = node('a'); link.href = url; link.download = `aura-run-${runId}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function setupRunHistory({ request, getState, mutate, onRestore, toast }) {
  const dialog = $('#run-history');
  let runs = [], selected = null, reports = new Map(), comparison = null, inputPage = 0;
  let session = 0, selectionRequest = 0, comparisonRequest = 0, selectedRunId = null;

  async function loadRun(runId) {
    const cache = reports;
    if (!cache.has(runId)) cache.set(runId, await request(`/api/v3/runs/${encodeURIComponent(runId)}`));
    return cache.get(runId);
  }
  function disableReportActions() {
    for (const id of ['history-json', 'history-native', 'history-restore']) $(`#${id}`).disabled = true;
  }
  function renderList() {
    const list = $('#history-runs'); list.replaceChildren();
    if (!runs.length) list.append(node('p', 'library-description', 'No runs yet.'));
    for (const run of runs) {
      const button = node('button', `saved-project${selectedRunId === run.runId ? ' selected' : ''}`);
      button.setAttribute('aria-pressed', String(selectedRunId === run.runId));
      button.append(node('strong', '', run.projectName || 'Untitled project'), node('span', '', `${statusText(run)}${run.isCurrent ? ' · Current run' : ''}`), node('small', '', `${time(run.startedAt)} · ${run.runId.slice(0, 8)}`));
      button.addEventListener('click', () => showRun(run)); list.append(button);
    }
  }
  async function showRun(metadata) {
    const opened = session, requested = ++selectionRequest;
    const current = () => opened === session && requested === selectionRequest && dialog.open;
    selected = null; selectedRunId = metadata.runId; disableReportActions(); renderList();
    $('#history-summary').replaceChildren(node('p', 'library-description', 'Loading selected report…'));
    try {
      const loaded = await loadRun(metadata.runId);
      if (!current()) return;
      selected = loaded;
      const content = $('#history-summary'); content.replaceChildren();
      content.append(node('h3', '', metadata.projectName || 'Untitled project'));
      const pair = (label, value) => { const row = node('p', 'history-summary-row'); row.append(node('span', '', label), node('strong', '', valueText(value))); content.append(row); };
      pair('Status', statusText(metadata)); pair('Run ID', metadata.runId); pair('Property method', metadata.propertyMethod);
      pair('Started', time(metadata.startedAt)); pair('Finished', time(metadata.finishedAt));
      pair('Current workspace', selected.isCurrent ? 'Current run' : selected.matchesCurrent ? 'Physical inputs match' : 'Physical inputs differ');
      if (selected.reason) pair('Archive reason', reasonText(selected.reason));
      if (selected.report) {
        const checks = selected.report.checkState?.checks || [];
        pair('Checks', `${checks.filter((check) => check.status === 'PASS').length} / ${checks.length} checks passed`);
        const timing = selected.report.executionState?.timingMs;
        if (timing) for (const [label, key] of [['Runtime startup / s', 'runtimeBootstrap'], ['Calculation, save & reopen / s', 'engineRunIncludingSaveReopen'], ['Total / s', 'total']])
          pair(label, (timing[key] / 1000).toFixed(3));
        if (selected.report.executionState?.message) content.append(node('p', 'inspector-notice inspector-warning', selected.report.executionState.message));
        if (!checks.length) content.append(node('p', 'library-description', 'No checks are recorded in this report.'));
      } else content.append(node('p', 'library-description', 'No calculation report is available for this record.'));
      $('#history-json').disabled = !selected.report;
      $('#history-native').disabled = !metadata.hasNativeCase;
      $('#history-restore').disabled = !metadata.hasProject || getState().workerBusy || ['running', 'queued'].includes(getState().run?.status);
    } catch (error) {
      if (!current()) return;
      $('#history-summary').replaceChildren(node('p', 'inspector-notice inspector-warning', 'Could not load the report. Select it again.'));
      toast(error.message, true);
    }
  }
  function renderComparison() {
    const content = $('#history-comparison-table'); content.replaceChildren();
    const kind = $('#history-kind').value;
    $('#history-entity-label').hidden = kind === 'inputs';
    if (!comparison) { content.append(node('p', 'library-description', 'Choose runs A and B, then compare.')); return; }
    const entries = comparison[kind];
    let rows;
    if (kind === 'inputs') {
      rows = entries.slice(inputPage * 100, (inputPage + 1) * 100);
      const pages = Math.max(1, Math.ceil(entries.length / 100)), pager = node('div', 'history-input-pager');
      const previous = node('button', '', 'Previous'), next = node('button', '', 'Next');
      previous.disabled = inputPage === 0; next.disabled = inputPage >= pages - 1;
      previous.addEventListener('click', () => { inputPage--; renderComparison(); }); next.addEventListener('click', () => { inputPage++; renderComparison(); });
      pager.append(previous, node('span', '', `${entries.length} differences · ${inputPage + 1} / ${pages} pages`), next); content.append(pager);
    } else rows = entries.filter((entry) => entry.id === $('#history-entity').value);
    if (!rows.length) { content.append(node('p', 'library-description', kind === 'inputs' ? 'No input differences.' : 'No comparable object results.')); return; }
    const table = node('table', 'data-table'), head = node('thead'), header = node('tr'), body = node('tbody');
    for (const label of kind === 'inputs' ? ['Input', 'A', 'B'] : ['Field', 'Unit', 'A', 'B', 'Difference B − A']) header.append(node('th', '', label));
    head.append(header); table.append(head, body);
    for (const entry of rows) {
      const row = node('tr');
      for (const value of kind === 'inputs' ? [entry.label, entry.displayA, entry.displayB] : [entry.field, entry.unit, entry.a, entry.b, entry.delta]) {
        const text = kind !== 'inputs' && typeof value === 'number' ? String(Number(value.toPrecision(8))) : valueText(value);
        const cell = node('td', '', text); cell.title = kind === 'inputs' ? entry.path : valueText(value); row.append(cell);
      }
      body.append(row);
    }
    content.append(table);
  }
  function populateEntities() {
    const kind = $('#history-kind').value, select = $('#history-entity'); select.replaceChildren(); inputPage = 0;
    if (comparison && kind !== 'inputs') {
      const unique = new Map(comparison[kind].map((entry) => [entry.id, entry]));
      for (const entry of unique.values()) select.append(option(entry.id, `${entry.tagA || '—'} → ${entry.tagB || '—'} · ${entry.id}`));
    }
    renderComparison();
  }
  $('#open-run-history').addEventListener('click', async () => {
    const opened = ++session;
    runs = []; selected = null; selectedRunId = null; reports = new Map(); comparison = null; inputPage = 0;
    disableReportActions(); renderList();
    $('#history-runs').replaceChildren(node('p', 'library-description', 'Loading run history…'));
    $('#history-summary').replaceChildren(node('p', 'library-description', 'Select a run to view its report.'));
    for (const id of ['history-a', 'history-b']) { $(`#${id}`).replaceChildren(); $(`#${id}`).disabled = false; }
    $('#history-compare').disabled = true;
    $('#history-comparison-note').textContent = 'Result differences use the report units. Input differences are listed by field.';
    for (const choice of $('#history-kind').options) choice.disabled = false;
    $('#history-kind').value = 'streams'; populateEntities(); dialog.showModal();
    try {
      const loaded = await request('/api/v3/runs');
      if (opened !== session || !dialog.open) return;
      runs = loaded.runs; renderList();
      const recorded = runs.filter((run) => run.hasReport);
      for (const id of ['history-a', 'history-b']) { const select = $(`#${id}`); select.replaceChildren(); for (const run of recorded) select.append(option(run.runId, `${run.projectName || 'Untitled project'} · ${statusText(run)} · ${time(run.startedAt)} · ${run.runId.slice(0, 8)}`)); }
      if (recorded.length > 1) $('#history-b').value = recorded[1].runId;
      $('#history-compare').disabled = recorded.length === 0;
    } catch (error) {
      if (opened !== session || !dialog.open) return;
      $('#history-runs').replaceChildren(node('p', 'inspector-notice inspector-warning', 'Could not load run history. Close and retry.'));
      toast(error.message, true);
    }
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    session++; selected = null; selectedRunId = null; disableReportActions();
  });
  $('#close-run-history').addEventListener('click', () => dialog.close());
  $('#history-json').addEventListener('click', () => downloadReport(selected.runId, selected.report));
  $('#history-native').addEventListener('click', async () => {
    const path = `/api/v3/runs/${encodeURIComponent(selected.runId)}/native`, link = node('a');
    if (globalThis.auraRequest) {
      try {
        const { blob, fileName } = await request(path), url = URL.createObjectURL(blob);
        link.href = url; link.download = fileName; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) { toast(error.message, true); }
    } else { link.href = path; link.download = `aura-${selected.runId}.dwxmz`; link.click(); }
  });
  $('#history-restore').addEventListener('click', async () => {
    if (getState().workerBusy || ['running', 'queued'].includes(getState().run?.status)) { $('#history-restore').disabled = true; toast('Wait for the current run before restoring inputs.'); return; }
    const opened = session;
    if (await mutate('/api/v3/runs/restore', { runId: selected.runId, expectedRevision: getState().revision }, 'Inputs restored. Undo is available. Run again if physical inputs differ.')) { onRestore(); if (opened === session) dialog.close(); }
  });
  $('#history-compare').addEventListener('click', async () => {
    const opened = session, requested = ++comparisonRequest;
    const current = () => opened === session && requested === comparisonRequest && dialog.open;
    $('#history-compare').disabled = true;
    $('#history-a').disabled = true; $('#history-b').disabled = true;
    comparison = null; populateEntities();
    $('#history-comparison-note').textContent = 'Loading and comparing runs…';
    try {
      const [a, b] = await Promise.all([loadRun($('#history-a').value), loadRun($('#history-b').value)]);
      if (!current()) return;
      comparison = compareReports(a.report, b.report);
      const resultsAvailable = a.report.status === 'PASS' && b.report.status === 'PASS' && a.report.result && b.report.result;
      for (const choice of $('#history-kind').options) choice.disabled = choice.value !== 'inputs' && !resultsAvailable;
      if (!resultsAvailable) $('#history-kind').value = 'inputs';
      const inputA = a.report.identity?.inputSnapshot ?? a.report.identity?.projectSnapshot, inputB = b.report.identity?.inputSnapshot ?? b.report.identity?.projectSnapshot;
      const notes = [resultsAvailable ? 'Differences are B − A in the report units. Objects are matched by ID.' : 'Both reports must have valid passing results to compare results. Input differences remain available.'];
      if (inputA?.propertyMethod !== inputB?.propertyMethod) notes.push('The property methods differ. Review input differences when interpreting results.');
      if (JSON.stringify([...(inputA?.compounds || [])].sort()) !== JSON.stringify([...(inputB?.compounds || [])].sort())) notes.push('The compounds differ. Missing values appear as —.');
      $('#history-comparison-note').textContent = notes.join(' '); populateEntities();
    } catch (error) { if (current()) { $('#history-comparison-note').textContent = 'Could not load the comparison. Try again.'; toast(error.message, true); } }
    finally { if (current()) { $('#history-compare').disabled = false; $('#history-a').disabled = false; $('#history-b').disabled = false; } }
  });
  $('#history-kind').addEventListener('change', populateEntities);
  $('#history-entity').addEventListener('change', renderComparison);
  for (const id of ['history-a', 'history-b']) $(`#${id}`).addEventListener('change', () => {
    comparison = null; $('#history-comparison-note').textContent = 'Run selection changed. Click Compare runs to update.'; populateEntities();
  });
}
