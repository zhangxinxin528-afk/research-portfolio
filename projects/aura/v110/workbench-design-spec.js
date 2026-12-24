import { taskActive, taskStatusText, taskProgressText } from './workbench-task-state.js';
const element = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };
const valueText = value => value == null ? '—' : String(value);
const statusText = status => taskStatusText(status) ?? ({ completed: 'Converged', unbracketed: 'Target not bracketed', not_converged: 'Iteration limit reached', failed: 'Point failed', error: 'Task failed', PASS: 'Passed', CHECK_FAILED: 'Engineering checks failed', ENGINE_FAILED: 'Engine failed', INVALID_INPUT: 'Invalid input' })[status] ?? status;

export function setupDesignSpec({ request, getState, mutate, toast }) {
  const dialog = document.querySelector('#design-spec'), form = dialog.querySelector('#design-spec-form');
  const parameter = dialog.querySelector('#design-parameter'), metric = dialog.querySelector('#design-metric');
  const lower = dialog.querySelector('#design-lower'), upper = dialog.querySelector('#design-upper');
  const target = dialog.querySelector('#design-target'), tolerance = dialog.querySelector('#design-tolerance');
  const iterations = dialog.querySelector('#design-iterations'), note = dialog.querySelector('#design-note');
  const start = dialog.querySelector('#design-start'), download = dialog.querySelector('#design-download');
  const apply = dialog.querySelector('#design-apply');
  const cancel = dialog.querySelector('#design-cancel');
  const results = dialog.querySelector('#design-results');
  let options, revision, current = null, session = 0, timer;
  const controls = [parameter, metric, lower, upper, target, tolerance, iterations];
  function choices(select, list, label) {
    select.replaceChildren(...list.map((item, index) => {
      const option = element('option', label(item)); option.value = String(index); return option;
    }));
  }
  function parameterUnits() {
    const selected = options.parameters[Number(parameter.value)];
    dialog.querySelector('#design-lower-label').textContent = `Lower bound / ${selected?.unit ?? '—'}`;
    dialog.querySelector('#design-upper-label').textContent = `Upper bound / ${selected?.unit ?? '—'}`;
    const span = selected ? Math.abs(selected.value) * .2 || 1 : 0;
    lower.value = selected ? String(selected.value - span) : '';
    upper.value = selected ? String(selected.value + span) : '';
  }
  function metricUnits() {
    const selected = options.metrics[Number(metric.value)];
    dialog.querySelector('#design-target-label').textContent = `Target value / ${selected?.unit ?? '—'}`;
    dialog.querySelector('#design-tolerance-label').textContent = `Absolute tolerance / ${selected?.unit ?? '—'}`;
  }
  function render(job) {
    current = job; results.replaceChildren();
    const active = taskActive(job), available = options.parameters.length && options.metrics.length;
    cancel.hidden = !active; cancel.disabled = job?.status === 'cancelling';
    start.disabled = active || !available;
    for (const control of controls) control.disabled = active || !available;
    download.disabled = job?.status !== 'completed' || !job.solution;
    apply.disabled = download.disabled || getState().workerBusy || job?.basePhysicalFingerprint !== getState().physicalFingerprint;
    if (!job) { note.textContent = available ? 'Enter bounds and a target in the shown units. Review or export the solution before applying it.' : 'No adjustable specifications or target metrics are available.'; return; }
    note.textContent = `${job.projectName} · ${statusText(job.status)} · Calculated ${job.rows.length} points${taskProgressText(job)}${job.message ? ` · ${job.message}` : ''}`;
    if (job.parameter && job.metric) {
      results.append(element('p', `${job.parameter.tag} · ${job.parameter.label} → ${job.metric.tag} · ${job.metric.label}; Target ${valueText(job.target)} ${job.metric.unit}, absolute tolerance ${valueText(job.tolerance)} ${job.metric.unit}`));
    }
    if (job.solution) {
      const solution = element('p', `Solution: ${valueText(job.solution.inputValue)} ${job.parameter.unit}; Actual target: ${valueText(job.solution.metricValue)} ${job.metric.unit}; Residual: ${valueText(job.solution.residual)} ${job.metric.unit}. This result uses an independent copy. Run the current project again after applying it.`);
      solution.className = 'design-solution'; results.append(solution);
    }
    if (!job.rows.length) return;
    const table = element('table'), head = element('thead'), header = element('tr'), body = element('tbody');
    for (const label of ['Step', `Input / ${job.parameter?.unit ?? ''}`, 'Status', `Actual target / ${job.metric?.unit ?? ''}`, `Residual / ${job.metric?.unit ?? ''}`, 'Note']) header.append(element('th', label));
    head.append(header); table.append(head, body);
    for (const row of job.rows) {
      const step = row.stage === 'lower' ? 'Lower endpoint' : row.stage === 'upper' ? 'Upper endpoint' : `Bisection ${row.iteration}`;
      const tr = element('tr');
      for (const value of [step, row.inputValue, statusText(row.status), row.metricValue, row.residual, row.message]) tr.append(element('td', valueText(value)));
      body.append(tr);
    }
    results.append(table);
  }
  async function poll(token, restoreInputs = false) {
    try {
      const job = await request('/api/v3/design-spec');
      if (token !== session || !dialog.open) return;
      if (restoreInputs && job?.basePhysicalFingerprint && job.basePhysicalFingerprint === getState().physicalFingerprint) {
        const parameterIndex = options.parameters.findIndex(item => item.unitId === job.parameter.unitId && item.field === job.parameter.field);
        const metricIndex = options.metrics.findIndex(item => item.collection === job.metric.collection && item.id === job.metric.id && item.field === job.metric.field);
        if (parameterIndex >= 0 && metricIndex >= 0) {
          parameter.value = String(parameterIndex); metric.value = String(metricIndex);
          parameterUnits(); metricUnits();
          lower.value = String(job.parameter.lower); upper.value = String(job.parameter.upper);
          target.value = String(job.target); tolerance.value = String(job.tolerance); iterations.value = String(job.maximumIterations);
        }
      }
      render(job);
      if (taskActive(job)) timer = setTimeout(() => poll(token), 1000);
    } catch (error) { if (token === session && dialog.open) note.textContent = error.message; }
  }
  document.querySelector('#open-design-spec').addEventListener('click', async () => {
    const token = ++session; clearTimeout(timer); revision = getState().revision;
    current = null; results.replaceChildren(); start.disabled = download.disabled = apply.disabled = true;
    for (const control of controls) control.disabled = true;
    dialog.showModal(); note.textContent = 'Loading design specification options…';
    try {
      const data = await request('/api/v3/study/options');
      if (token !== session || !dialog.open) return;
      options = data;
      choices(parameter, options.parameters, item => `${item.tag} · ${item.label} / ${item.unit}`);
      choices(metric, options.metrics, item => `${item.tag} · ${item.label} / ${item.unit}`);
      parameterUnits(); metricUnits(); await poll(token, true);
    } catch (error) { if (token === session && dialog.open) note.textContent = error.message; }
  });
  parameter.addEventListener('change', parameterUnits); metric.addEventListener('change', metricUnits);
  cancel.addEventListener('click', async () => {
    const token = session; cancel.disabled = true;
    try { const job = await request('/api/v3/design-spec/cancel', { studyId: current.studyId }); if (token === session && dialog.open) { render(job); clearTimeout(timer); timer = setTimeout(() => poll(token), 1000); } }
    catch (error) { if (token === session && dialog.open) { note.textContent = error.message; await poll(token); } }
  });
  dialog.querySelector('#close-design-spec').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { session++; clearTimeout(timer); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!(Number(lower.value) < Number(upper.value))) { note.textContent = 'The lower bound must be less than the upper bound.'; return; }
    const input = options.parameters[Number(parameter.value)], output = options.metrics[Number(metric.value)];
    const config = { parameter: { unitId: input.unitId, field: input.field, lower: Number(lower.value), upper: Number(upper.value) },
      metric: { collection: output.collection, id: output.id, field: output.field }, target: Number(target.value), tolerance: Number(tolerance.value), maximumIterations: Number(iterations.value) };
    const token = session; start.disabled = apply.disabled = true; clearTimeout(timer);
    for (const control of controls) control.disabled = true;
    try {
      const job = await request('/api/v3/design-spec', { expectedRevision: revision, config });
      if (token !== session || !dialog.open) return;
      render(job); if (taskActive(job)) timer = setTimeout(() => poll(token), 1000);
    } catch (error) {
      if (token === session && dialog.open) { render(current); note.textContent = error.message; }
    }
  });
  download.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(current, null, 2)], { type: 'application/json;charset=utf-8' }));
    const link = element('a'); link.href = url; link.download = `aura-design-spec-${current.studyId}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Solution JSON exported');
  });
  apply.addEventListener('click', async () => {
    if (getState().workerBusy) { note.textContent = 'Wait for the current run before applying the solution.'; return; }
    const token = session; apply.disabled = start.disabled = true;
    const message = 'Solution applied. Run the flowsheet again; Undo is available.';
    const applied = await mutate('/api/v3/design-spec/apply', { studyId: current.studyId, expectedRevision: getState().revision }, message);
    if (token !== session || !dialog.open) return;
    render(current);
    if (applied) { revision = getState().revision; note.textContent = message; }
  });
}
