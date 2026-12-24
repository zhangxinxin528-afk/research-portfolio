import { taskActive, taskStatusText, taskProgressText } from './workbench-task-state.js';
const element = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };
const valueText = value => value == null ? '—' : String(value);
const statusText = status => taskStatusText(status) ?? ({ completed: 'All points passed', partial: 'Some points failed', failed: 'All points failed', error: 'Failed', PASS: 'Passed', CHECK_FAILED: 'Engineering checks failed', ENGINE_FAILED: 'Engine failed', INVALID_INPUT: 'Invalid input' })[status] ?? status;

export function setupStudy({ request, getState, toast }) {
  const dialog = document.querySelector('#sensitivity-study');
  const parameter = dialog.querySelector('#study-parameter'), metric = dialog.querySelector('#study-metric');
  const values = dialog.querySelector('#study-values'), note = dialog.querySelector('#study-note');
  const start = dialog.querySelector('#study-start'), results = dialog.querySelector('#study-results');
  const download = dialog.querySelector('#study-download');
  const cancel = dialog.querySelector('#study-cancel');
  let options, revision, current = null, timer, session = 0;
  function choices(select, list, label) {
    select.replaceChildren(...list.map((item, index) => {
      const option = element('option', label(item)); option.value = String(index); return option;
    }));
  }
  function showUnit() {
    const input = options.parameters[Number(parameter.value)];
    dialog.querySelector('#study-value-label').textContent = input ? `Point values / ${input.unit} (comma or newline separated; up to 20 points)` : 'No parameters are available for a study';
    values.value = input ? String(input.value) : '';
  }
  function render(job) {
    current = job;
    results.replaceChildren();
    const active = taskActive(job);
    cancel.hidden = !active; cancel.disabled = job?.status === 'cancelling';
    start.disabled = active || !options.parameters.length || !options.metrics.length;
    parameter.disabled = metric.disabled = values.disabled = active;
    download.disabled = !job?.rows?.length;
    if (!job) { note.textContent = 'Each point runs in an independent copy. The current project is preserved.'; return; }
    note.textContent = `${job.projectName} · ${statusText(job.status)} · ${job.completed} / ${job.total} points${taskProgressText(job)}${job.message ? ` · ${job.message}` : ''}`;
    if (!job.rows.length) return;
    const table = element('table'), head = element('thead'), header = element('tr');
    const inputUnit = job.parameter?.unit ?? '', outputUnit = job.metric?.unit ?? '';
    for (const label of ['Point', `Input / ${inputUnit}`, 'Status', `Target value / ${outputUnit}`, 'Note']) header.append(element('th', label));
    head.append(header); table.append(head);
    const body = element('tbody');
    for (const row of job.rows) {
      const tr = element('tr');
      for (const value of [row.index + 1, row.inputValue, statusText(row.status), row.metricValue, row.message || '—']) tr.append(element('td', valueText(value)));
      body.append(tr);
    }
    table.append(body); results.append(table);
    if (job.parameter && job.metric) {
      results.prepend(element('p', `${job.parameter.tag} · ${job.parameter.label} → ${job.metric.tag} · ${job.metric.label}`));
      drawTrend(results, job);
    }
  }
  async function poll(token, restoreInputs = false) {
    try {
      const job = await request('/api/v3/study');
      if (token !== session || !dialog.open) return;
      if (restoreInputs && job?.config && job.basePhysicalFingerprint === getState().physicalFingerprint) {
        parameter.value = String(options.parameters.findIndex(item => item.unitId === job.parameter.unitId && item.field === job.parameter.field));
        metric.value = String(options.metrics.findIndex(item => item.collection === job.metric.collection && item.id === job.metric.id && item.field === job.metric.field));
        showUnit(); values.value = job.config.parameter.values.join(', ');
      }
      render(job);
      if (taskActive(job)) timer = setTimeout(() => poll(token), 1000);
    } catch (error) { if (token === session) note.textContent = error.message; }
  }
  document.querySelector('#open-study').addEventListener('click', async () => {
    const token = ++session;
    clearTimeout(timer);
    revision = getState().revision;
    dialog.showModal();
    note.textContent = 'Loading study options…';
    start.disabled = true;
    try {
      const data = await request('/api/v3/study/options');
      if (token !== session || !dialog.open) return;
      options = data;
      choices(parameter, options.parameters, item => `${item.tag} · ${item.label} / ${item.unit}`);
      choices(metric, options.metrics, item => `${item.tag} · ${item.label} / ${item.unit}`);
      showUnit();
      await poll(token, true);
    } catch (error) { if (token === session) note.textContent = error.message; }
  });
  parameter.addEventListener('change', showUnit);
  cancel.addEventListener('click', async () => {
    const token = session; cancel.disabled = true;
    try { const job = await request('/api/v3/study/cancel', { studyId: current.studyId }); if (token === session && dialog.open) { render(job); clearTimeout(timer); timer = setTimeout(() => poll(token), 1000); } }
    catch (error) { if (token === session && dialog.open) { note.textContent = error.message; await poll(token); } }
  });
  dialog.querySelector('#close-study').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { session++; clearTimeout(timer); });
  start.addEventListener('click', async () => {
    const tokens = values.value.trim().split(/[,，\s]+/).filter(Boolean), numbers = tokens.map(Number);
    if (!numbers.length || numbers.length > 20 || numbers.some(value => !Number.isFinite(value))) {
      note.textContent = 'Enter 1–20 finite values separated by commas or newlines.'; return;
    }
    const input = options.parameters[Number(parameter.value)], output = options.metrics[Number(metric.value)];
    const config = { parameter: { unitId: input.unitId, field: input.field, values: numbers },
      metric: { collection: output.collection, id: output.id, field: output.field } };
    const token = session;
    start.disabled = true;
    try {
      const job = await request('/api/v3/study', { expectedRevision: revision, config });
      if (token !== session || !dialog.open) return;
      render(job); timer = setTimeout(() => poll(token), 1000);
    } catch (error) { if (token === session) { note.textContent = error.message; start.disabled = false; } }
  });
  download.addEventListener('click', () => {
    const csvCell = value => `"${(typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? "'" : '') + valueText(value).replaceAll('"', '""')}"`;
    const rows = [['point', `input (${current.parameter?.unit ?? ''})`, 'status', `target (${current.metric?.unit ?? ''})`, 'runId', 'message'],
      ...current.rows.map(row => [row.index + 1, row.inputValue, row.status, row.metricValue, row.runId, row.message])];
    const url = URL.createObjectURL(new Blob(['\ufeff', rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = element('a'); link.href = url; link.download = `aura-study-${current.studyId}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Sensitivity CSV exported');
  });
}

function drawTrend(parent, job) {
  const valid = job.rows.filter(row => row.status === 'PASS' && Number.isFinite(row.metricValue));
  if (valid.length < 2) return;
  const ns = 'http://www.w3.org/2000/svg';
  const shape = (tag, attrs, text) => { const node = document.createElementNS(ns, tag); for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value); if (text !== undefined) node.textContent = text; return node; };
  const minX = Math.min(...valid.map(row => row.inputValue)), maxX = Math.max(...valid.map(row => row.inputValue));
  const minY = Math.min(...valid.map(row => row.metricValue)), maxY = Math.max(...valid.map(row => row.metricValue));
  const x = value => minX === maxX ? 330 : 90 + (value - minX) / (maxX - minX) * 480;
  const y = value => minY === maxY ? 140 : 230 - (value - minY) / (maxY - minY) * 180;
  const svg = shape('svg', { viewBox: '0 0 680 300', role: 'img', 'aria-label': `${job.parameter.label} vs ${job.metric.label} sensitivity trend; failed points are not connected` });
  svg.classList.add('study-chart');
  svg.append(shape('path', { d: 'M90 40V230H585', fill: 'none', stroke: '#70889a' }));
  svg.append(shape('text', { x: 90, y: 22, 'font-size': 12 }, `${job.metric.label} / ${job.metric.unit}`));
  svg.append(shape('text', { x: 330, y: 287, 'font-size': 12, 'text-anchor': 'middle' }, `${job.parameter.label} / ${job.parameter.unit}`));
  for (const [value, position] of [[minX,90],[maxX,570]]) svg.append(shape('text', { x: position, y: 252, 'font-size': 11, 'text-anchor': 'middle' }, String(Number(value.toPrecision(6)))));
  for (const [value, position] of [[minY,230],[maxY,50]]) svg.append(shape('text', { x: 80, y: position, 'font-size': 11, 'text-anchor': 'end' }, String(Number(value.toPrecision(6)))));
  let previous = null;
  for (const row of job.rows) {
    if (row.status !== 'PASS' || !Number.isFinite(row.metricValue)) { previous = null; continue; }
    if (previous) svg.append(shape('line', { x1: x(previous.inputValue), y1: y(previous.metricValue), x2: x(row.inputValue), y2: y(row.metricValue), stroke: '#18699b', 'stroke-width': 2 }));
    const circle = shape('circle', { cx: x(row.inputValue), cy: y(row.metricValue), r: 4, fill: '#18699b' });
    circle.append(shape('title', {}, `${row.inputValue} → ${row.metricValue}`)); svg.append(circle); previous = row;
  }
  parent.append(svg);
}
