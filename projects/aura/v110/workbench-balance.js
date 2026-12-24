const node = (tag, text) => { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; return element; };
const value = number => number == null ? '—' : typeof number === 'number' ? String(Number(number.toPrecision(8))) : String(number);
function table(headers, rows) {
  const element = node('table'), head = node('thead'), body = node('tbody'), header = node('tr');
  element.className = 'data-table';
  for (const label of headers) header.append(node('th', label));
  head.append(header);
  for (const values of rows) { const row = node('tr'); for (const item of values) { const cell = node('td', value(item)); if (typeof item === 'number') cell.title = String(item); row.append(cell); } body.append(row); }
  element.append(head, body); return element;
}

export function renderFlowsheetBalance(parent, balance, project) {
  parent.replaceChildren();
  parent.className = 'balance-panel';
  const units = new Map(project.units.map(unit => [unit.id, unit.tag]));
  const streams = new Map(project.streams.map(stream => [stream.id, stream.tag]));
  const energy = balance.totals.energy, overview = node('div');
  overview.className = 'balance-overview';
  for (const [label, amount, unit] of [
    ['Mass residual', balance.totals.mass.residual, 'kg/s'], ['Energy residual', energy.residualKW, 'kW'],
    ['Net external heat', energy.heatIntoProcessKW, 'kW'], ['Net work input', energy.workIntoProcessKW, 'kW'],
  ]) {
    const metric = node('div'), output = node('strong', value(amount)); output.title = String(amount);
    metric.append(node('span', label), output, node('small', unit)); overview.append(metric);
  }
  parent.append(overview);
  parent.append(node('p', 'Feeds and products define the process boundary. Internal recycle is counted once. Residuals are inputs minus outputs; energy includes external heat and net work.'));
  parent.append(table(['Quantity', 'In', 'Out', 'Residual', 'Unit'], [
    ['Total mass', balance.totals.mass.in, balance.totals.mass.out, balance.totals.mass.residual, 'kg/s'],
    ...Object.entries(balance.totals.elements).map(([element, totals]) => [`${element} Element`, totals.in, totals.out, totals.residual, 'mol atoms/s']),
  ]));
  parent.append(node('h3', 'Process energy'));
  parent.append(node('p', energy.basis === 'formation-corrected' ? 'Reactive process: sensible enthalpy plus standard formation enthalpy.' : 'Nonreactive process: stream sensible enthalpy reference.'));
  parent.append(table(['Metric', 'Value / kW'], [
    ['Feed enthalpy flow', energy.inKW], ['Product enthalpy flow', energy.outKW], ['External heat (positive into process)', energy.heatIntoProcessKW],
    ['Net work input (consumption minus production)', energy.workIntoProcessKW], ['Energy residual', energy.residualKW],
  ]));
  parent.append(node('h3', 'Boundary streams'));
  parent.append(table(['Boundary', 'Equipment', 'Stream', 'Mass flow / kg/s', 'Sensible enthalpy flow / kW', 'Total enthalpy flow / kW'],
    balance.boundaryStreams.map(row => [row.direction === 'in' ? 'Feed' : 'Product', units.get(row.unitId) ?? row.unitId, streams.get(row.streamId) ?? row.streamId,
      row.massFlowKgPerS, row.sensibleEnthalpyFlowKW, row.totalEnthalpyFlowKW])));
  parent.append(node('h3', 'Component flows'));
  if (balance.hasReaction) parent.append(node('p', 'Reactions change component flows. Component differences describe conversion; mass and element residuals check conservation.'));
  parent.append(table(['Compound', 'Feed / mol/s', 'Product / mol/s', 'Difference / mol/s'],
    Object.entries(balance.totals.compounds).map(([compound, totals]) => [compound, totals.in, totals.out, totals.residual])));
  parent.append(node('h3', 'Heat and work'));
  parent.append(table(['Equipment', 'Net external heat / kW', 'Net work input / kW', 'Internal heat exchange / kW'],
    balance.energyUnits.map(row => [units.get(row.unitId) ?? row.unitId, row.heatIntoProcessKW, row.workIntoProcessKW, row.internalHeatDutyKW])));
  for (const issue of balance.issues) parent.append(node('p', `Missing data: ${issue.message} (${issue.path})`));
  for (const note of balance.notes) parent.append(node('p', note));
  parent.append(node('p', 'These tables show values and data availability. Use the calculation report for solver and conservation checks.'));
}

export function setupBalancePanel(request, getState) {
  let pending = 0;
  return async parent => {
    const token = ++pending, state = getState(), report = state.run?.report;
    const content = node('div'); parent.replaceChildren(content);
    if (state.run?.status !== 'completed' || report?.status !== 'PASS' || report.resultStale || report.identity?.physicalFingerprint !== state.physicalFingerprint) {
      content.replaceChildren(node('p', 'Run the current flowsheet to view mass and energy balances.')); return;
    }
    if (report.flowsheetBalance) { renderFlowsheetBalance(content, report.flowsheetBalance, state.project); return; }
    content.replaceChildren(node('p', 'Loading boundary balances…'));
    try {
      const response = await request('/api/v3/balance');
      if (token !== pending || !content.isConnected || getState().run?.runId !== response.runId || getState().physicalFingerprint !== response.physicalFingerprint) return;
      renderFlowsheetBalance(content, response.balance, getState().project);
    } catch (error) { if (token === pending && content.isConnected) content.replaceChildren(node('p', error.message)); }
  };
}
