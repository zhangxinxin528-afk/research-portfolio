const escape = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const display = value => value == null || (typeof value === 'number' && !Number.isFinite(value)) ? '—'
  : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : typeof value === 'object' ? JSON.stringify(value) : String(value);
const cell = value => `<td>${escape(display(value))}</td>`;
const table = (headers, rows) => rows.length ? `<table><thead><tr>${headers.map(header => `<th>${escape(header)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell).join('')}</tr>`).join('')}</tbody></table>` : '<p class="muted">No records available.</p>';
const section = (title, content) => `<section><h2>${escape(title)}</h2>${content}</section>`;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const types = { absorption_column: 'Absorption / stripping', three_phase_separator: 'Three-phase separator', feed: 'Feed', product: 'Product', heater: 'Heater / cooler', mixer: 'Mixer', flash: 'Vapor–liquid separator', pump: 'Pump', compressor: 'Compressor (consumes work)', expander: 'Expander (produces work)', valve: 'Valve', heat_exchanger: 'Heat exchanger', conversion_reactor: 'Conversion reactor', pfr: 'Plug-flow reactor', cstr: 'Stirred-tank reactor', equilibrium_reactor: 'Equilibrium reactor', gibbs_reactor: 'Gibbs reactor', splitter: 'Splitter', recycle: 'Recycle', distillation_column: 'Distillation column', solids_separator: 'Solids separator' };
const methods = { 'water-steam': 'Steam Tables / IAPWS-IF97', nrtl: 'NRTL', 'original-unifac': 'Original UNIFAC', 'peng-robinson': 'Peng–Robinson', 'suspended-solids': 'Suspended solids / Raoult' };
const fields = {
  temperatureK: ['Temperature', 'K'], pressurePa: ['Absolute pressure', 'Pa'], massFlowKgPerS: ['Mass flow', 'kg/s'], molarFlowMolPerS: ['Molar flow', 'mol/s'],
  enthalpyKJPerKg: ['Specific enthalpy', 'kJ/kg'], vaporMoleFraction: ['Vapor mole fraction', 'mol/mol'],
  outletTemperatureK: ['Outlet temperature', 'K'], outletPressurePa: ['Outlet absolute pressure', 'Pa'], pressureDropPa: ['Pressure drop', 'Pa'], pressureIncreasePa: ['Pressure rise', 'Pa'],
  heatDutyW: ['Heat duty', 'W'], heatDutyKW: ['Heat duty', 'kW'], powerKW: ['Shaft power', 'kW'], heatLossKW: ['Heat loss', 'kW'],
  volumeM3: ['Reactor volume', 'm³'], residenceTimeSeconds: ['Residence time', 's'], steadyStateTolerance: ['Steady-state tolerance', '—'], initialTimeSteps: ['Initial time-step count', '—'], reactionSetId: ['Reaction set', '—'], phase: ['Reaction phase', '—'],
  hotOutletTemperatureK: ['Hot-side outlet temperature', 'K'], coldOutletTemperatureK: ['Cold-side outlet temperature', 'K'], hotPressureDropPa: ['Hot-side pressure drop', 'Pa'], coldPressureDropPa: ['Cold-side pressure drop', 'Pa'],
  efficiencyPercent: ['Efficiency', '%'], conversionPercent: ['Specified conversion', '%'], actualConversionPercent: ['Actual conversion', '%'],
  massFraction: ['Mass fraction', 'kg/kg'], moleFraction: ['Mole fraction', 'mol/mol'], splitFraction: ['Outlet 1 split fraction', '1'],
  temperatureToleranceK: ['Temperature tolerance', 'K'], pressureTolerancePa: ['Pressure tolerance', 'Pa'], massFlowToleranceKgPerS: ['Mass flow tolerance', 'kg/s'],
  maximumIterations: ['Maximum iterations', '1'], iterationsTaken: ['Iterations completed', '1'], iterationCount: ['Iteration count', '1'],
  iterations: ['Iterations completed', '1'], backtracks: ['Backtracks', '1'], initialTimeStepsUsed: ['Initial time steps used', '1'],
  speciesResidualMolPerS: ['Species residual', 'mol/s'], speciesThresholdMolPerS: ['Species residual bound', 'mol/s'],
  energyResidualKW: ['Energy residual', 'kW'], energyThresholdKW: ['Energy residual bound', 'kW'], physicalTolerance: ['Effective physical tolerance', '1'],
  stageCount: ['Stages', '1'], feedStage: ['Feed stage', '1'], refluxRatio: ['Reflux ratio', '1'], bottomsMolarFlowMolPerS: ['Bottoms flow', 'mol/s'],
  topPressurePa: ['Top pressure', 'Pa'], condenserDutyKW: ['Condenser duty', 'kW'], reboilerDutyKW: ['Reboiler duty', 'kW'],
  solidRecoveryPercent: ['Solid recovery', '%'], liquidRecoveryPercent: ['Liquid recovery', '%'],
  solidMoleFraction: ['Solid mole fraction', 'mol/mol'], solidMassFlowKgPerS: ['Solid mass flow', 'kg/s'], liquidMassFlowKgPerS: ['Liquid mass flow', 'kg/s'],
  mode: ['Calculation mode', '—'], calculated: ['Calculated', '—'], converged: ['Converged', '—'], pressureBehavior: ['Pressure rule', '—'],
};

function leaves(value, path = '') {
  if (object(value) || Array.isArray(value)) return Object.entries(value).flatMap(([key, child]) => leaves(child, path ? `${path}.${key}` : key));
  return [[path, value]];
}
function field(path) {
  if (path.includes('massFractions.')) return [`${path.split('massFractions.')[1]} Mass fraction`, 'kg/kg'];
  if (path.startsWith('splitRatios.')) return [`Outlet ${Number(path.split('.')[1]) + 1} split fraction`, '1'];
  return fields[path.split('.').at(-1)] ?? [path, '—'];
}
function parameterRows(owner, values) {
  return leaves(values).map(([path, value]) => { const [label, unit] = field(path); return [...owner, label, path, value, unit]; });
}

function balanceSection(balance, units, streams) {
  if (!balance) return '';
  const totalRows = [['Total mass', 'kg/s', balance.totals.mass.in, balance.totals.mass.out, balance.totals.mass.residual, balance.totals.mass.available ? 'Available' : 'Missing']];
  for (const [compound, item] of Object.entries(balance.totals.compounds)) totalRows.push([`${compound} (${balance.hasReaction ? 'Reaction component change' : 'Compound'})`, 'mol/s', item.in, item.out, item.residual, item.available ? 'Available' : 'Missing']);
  for (const [element, item] of Object.entries(balance.totals.elements)) totalRows.push([`${element} Element`, 'mol atoms/s', item.in, item.out, item.residual, item.available ? 'Available' : 'Missing']);
  const energy = balance.totals.energy;
  const boundaryRows = balance.boundaryStreams.map(row => [row.direction === 'in' ? 'Feed' : 'Product', units.get(row.unitId)?.tag ?? row.unitId,
    streams.get(row.streamId)?.tag ?? row.streamId, row.massFlowKgPerS, row.sensibleEnthalpyFlowKW, row.formationEnthalpyFlowKW, row.totalEnthalpyFlowKW]);
  const equipmentRows = balance.energyUnits.map(row => [units.get(row.unitId)?.tag ?? row.unitId, types[row.type] ?? row.type,
    row.heatIntoProcessKW, row.workIntoProcessKW, row.internalHeatDutyKW, row.heatLossKW, row.available ? 'Available' : 'Missing']);
  return section('Process mass and energy boundary', `<p>${balance.available ? 'Boundary data are available' : 'Boundary data are missing or invalid'}. Data availability does not establish conservation.</p>`
    + table(['Boundary', 'Equipment', 'Stream', 'Mass / kg/s', 'Sensible enthalpy flow / kW', 'Formation enthalpy flow / kW', 'Total enthalpy flow / kW'], boundaryRows)
    + table(['Quantity', 'Unit', 'Inlet', 'Outlet', 'Residual (in − out)', 'Data'], totalRows)
    + table(['Equipment', 'Type', 'External heat input / kW', 'Shaft work input / kW', 'Internal heat exchange / kW', 'Heat loss / kW', 'Data'], equipmentRows)
    + table(['Energy quantity', 'Recorded value'], [['Energy basis', energy.basis === 'formation-corrected' ? 'Sensible plus standard formation enthalpy' : 'Engine sensible enthalpy'],
      ['Inlet enthalpy flow / kW', energy.inKW], ['Outlet enthalpy flow / kW', energy.outKW], ['External heat input / kW', energy.heatIntoProcessKW], ['Shaft work input / kW', energy.workIntoProcessKW],
      ['Energy residual (in + heat + work − out) / kW', energy.residualKW], ['Energy data', energy.available ? 'Available' : 'Missing']])
    + balance.notes.map(note => `<p class="muted">${escape(note)}</p>`).join('')
    + (balance.issues.length ? table(['Missing or invalid field', 'Note'], balance.issues.map(issue => [issue.path, issue.message])) : ''));
}

/** flowsheetSvg must come from serializeFlowsheetSvg, never user-provided HTML or SVG. */
export function buildEngineeringReport(project, report, flowsheetSvg = '') {
  if (report?.status !== 'PASS' || report.resultStale || !object(report.result?.streams) || !object(report.result?.units))
    throw new Error('Export requires valid, current results that pass the engineering checks.');
  const snapshot = report.identity?.projectSnapshot ?? project;
  const input = report.identity?.inputSnapshot ?? snapshot;
  const title = project.name ?? snapshot.name ?? 'Engineering calculation report';
  const engine = report.identity?.engine;
  const units = new Map((snapshot.units ?? []).map(unit => [unit.id, unit]));
  const streams = new Map((snapshot.streams ?? []).map(stream => [stream.id, stream]));
  // Presentation edits do not change the solved inputs; match labels to the current exported SVG.
  for (const unit of project.units ?? []) if (units.has(unit.id)) units.set(unit.id, { ...units.get(unit.id), tag: unit.tag });
  for (const stream of project.streams ?? []) if (streams.has(stream.id)) streams.set(stream.id, { ...streams.get(stream.id), tag: stream.tag });
  const inputUnits = input.units ?? [];
  const inputRows = inputUnits.flatMap(unit => parameterRows([units.get(unit.id)?.tag ?? unit.id, types[unit.type] ?? unit.type], unit.spec ?? {}));
  const columns = Object.entries(report.result.units).filter(([, result]) => ['distillation_column', 'absorption_column'].includes(result.type));
  const unitRows = Object.entries(report.result.units).flatMap(([id, result]) => parameterRows([units.get(id)?.tag ?? id, types[result?.type] ?? result?.type], ['distillation_column', 'absorption_column'].includes(result?.type) ? Object.fromEntries(Object.entries(result).filter(([key]) => !['stages', 'stageResiduals'].includes(key))) : result ?? { result: null }));
  const stageCompounds = input.compounds ?? [];
  const stageRows = columns.flatMap(([id, result]) => result.stages.map(stage => [units.get(id)?.tag ?? id, stage.stage, 'Liquid', result.phase2 === 'liquid' ? 'Liquid' : 'Vapor', stage.temperatureK, stage.pressurePa, stage.liquidMolarFlowMolPerS, stage.vaporMolarFlowMolPerS,
    ...stageCompounds.flatMap(compound => [stage.liquidMoleFractions[compound], stage.vaporMoleFractions[compound]])]));
  const residualRows = columns.flatMap(([id, result]) => (result.stageResiduals ?? []).flatMap(stage => stageCompounds.map((compound, index) => [units.get(id)?.tag ?? id, stage.stage, compound,
    stage.componentMoleResidualsMolPerS[index], stage.energyResidualKW, stage.fugacityRelativeResiduals?.[index], stage.fugacityAbsoluteResidualsPa?.[index]])));
  const streamIds = [...new Set([...streams.keys(), ...Object.keys(report.result.streams)])];
  const streamRows = streamIds.map(id => {
    const result = report.result.streams[id];
    return [streams.get(id)?.tag ?? id, id, result?.temperatureK, result?.pressurePa, result?.massFlowKgPerS,
      result?.molarFlowMolPerS, result?.vaporMoleFraction, result?.enthalpyKJPerKg];
  });
  const compositionRows = streamIds.flatMap(id => {
    const result = report.result.streams[id];
    const compounds = [...new Set([...(input.compounds ?? []), ...Object.keys(result?.massFractions ?? {}), ...Object.keys(result?.composition ?? {})])];
    return compounds.map(compound => [streams.get(id)?.tag ?? id, compound, result?.massFractions?.[compound],
      result?.composition?.[compound]?.moleFraction, result?.composition?.[compound]?.massFlowKgPerS, result?.composition?.[compound]?.molarFlowMolPerS]);
  });
  const checks = report.checkState?.checks ?? [], failed = checks.filter(check => check.status !== 'PASS');
  const checkRows = failed.map(check => [check.name, check.status, check.actual, check.expected ?? check.expectedRange, check.residual, check.threshold, check.source]);
  const sources = [];
  for (const [path, value] of leaves(snapshot.provenance ?? {})) sources.push(['Project', path, value]);
  if (snapshot.thermo?.source != null) sources.push(['Property method', 'thermo.source', snapshot.thermo.source]);
  for (const unit of snapshot.units ?? []) if (unit.provenance != null) sources.push(['Equipment', units.get(unit.id)?.tag ?? unit.id, unit.provenance]);
  for (const stream of snapshot.streams ?? []) if (stream.provenance != null) sources.push(['Stream', streams.get(stream.id)?.tag ?? stream.id, stream.provenance]);
  const metadata = [
    ['Display project name', title], ['Run project name', snapshot.name], ['Run ID', report.identity?.runId], ['Report status', report.status],
    ['Engine', engine?.name], ['Engine version', engine?.version], ['Engine interface', engine?.interfaceType],
    ['Property method', methods[input.propertyMethod] ?? input.propertyMethod], ['Selected compounds', (input.compounds ?? []).join(', ')],
    ['Physical input fingerprint', report.identity?.physicalFingerprint], ['Native file reopened', report.executionState?.reopen],
  ];
  const connections = (input.streams ?? []).map(stream => [streams.get(stream.id)?.tag ?? stream.id,
    units.get(stream.source?.unitId)?.tag ?? stream.source?.unitId, stream.source?.port,
    units.get(stream.target?.unitId)?.tag ?? stream.target?.unitId, stream.target?.port]);
  const figure = flowsheetSvg ? section('Flowsheet', `<div class="flowsheet">${flowsheetSvg.replace(/^\s*<\?xml[^?]*\?>\s*/, '')}</div>`) : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} · Engineering calculation report</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 24px auto; max-width: 1280px; padding: 0 20px; color: #1f3344; background: #fff; font: 13px/1.5 "Segoe UI", "Microsoft YaHei", sans-serif; }
  h1 { font-size: 25px; margin-bottom: 8px; } h2 { font-size: 18px; margin: 24px 0 10px; break-after: avoid; }
  p { margin: 8px 0; } .muted { color: #526575; } .warning { color: #8d211e; font-weight: 600; }
  table { border-collapse: collapse; width: 100%; margin: 8px 0 16px; table-layout: auto; }
  th, td { border: 1px solid #cbd5df; padding: 6px 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  th { background: #eaf0f5; font-weight: 600; } thead { display: table-header-group; } tr { break-inside: avoid; }
  .flowsheet { border: 1px solid #cbd5df; padding: 8px; } .flowsheet svg { display: block; width: 100%; height: auto; max-height: 165mm; }
  @media print { body { margin: 0; padding: 0; max-width: none; font-size: 9pt; } th, td { padding: 4px 5px; } .flowsheet { break-inside: avoid; } }
</style></head><body>
<header><p class="muted">AURA · Process simulation</p><h1>${escape(title)}</h1><p>Engineering calculation report · Recorded engineering checks passed</p></header>
${section('Run identity and property method', table(['Project', 'Recorded value'], metadata))}
${figure}
${section('Input specifications', '<p class="muted">Inputs come from the saved run snapshot. Equipment and stream labels match the current flowsheet. Values retain their recorded precision and units. Missing values appear as —.</p>' + table(['Equipment', 'Type', 'Parameter', 'Field', 'Input value', 'Unit'], inputRows))}
${input.reactions?.length ? section('Reaction definitions', table(['Reaction', 'ID', 'Field', 'Input value'], input.reactions.flatMap(reaction => leaves(reaction).map(([path, value]) => [reaction.name, reaction.id, path, value])))) : ''}
${input.reactionSets?.length ? section('Reaction sets', table(['Reaction set', 'ID', 'Reaction IDs'], input.reactionSets.map(set => [set.name, set.id, set.reactionIds.join(', ')]))) : ''}
${input.thermo ? section('Property parameters', table(['Parameter', 'Input value'], leaves(input.thermo))) : ''}
${section('Stream connections', table(['Stream', 'Upstream equipment', 'Outlet', 'Downstream equipment', 'Inlet'], connections))}
${section('Equipment results', table(['Equipment', 'Type', 'Parameter', 'Field', 'Readback value', 'Unit'], unitRows))}
${stageRows.length ? section('Column stage results', table(['Column', 'Stage', 'Phase 1', 'Phase 2', 'T / K', 'P / Pa', 'Phase 1 / mol/s', 'Phase 2 / mol/s', ...stageCompounds.flatMap(compound => ['Phase 1 x ' + compound, 'Phase 2 x ' + compound])], stageRows)) : ''}
${residualRows.length ? section('Column stage residuals', '<p>Raw phase residuals require review; native convergence does not establish phase accuracy for trace components.</p>' + table(['Column', 'Stage', 'Compound', 'Component / mol/s', 'Energy / kW', 'Relative fugacity', 'Fugacity / Pa'], residualRows)) : ''}
${section('Stream results', table(['Stream', 'Internal ID', 'Temperature / K', 'Absolute pressure / Pa', 'Mass flow / kg/s', 'Molar flow / mol/s', 'Vapor mole fraction / mol/mol', 'Specific enthalpy / kJ/kg'], streamRows))}
${section('Stream composition', '<p class="muted">Zero-flow composition may be undefined and appears as —. Missing composition is not replaced with zero or normalized.</p>' + table(['Stream', 'Compound', 'Mass fraction / kg/kg', 'Mole fraction / mol/mol', 'Component mass flow / kg/s', 'Component molar flow / mol/s'], compositionRows))}
${balanceSection(report.flowsheetBalance, units, streams)}
${section('Engineering check summary', `<p>Check status: ${escape(display(report.checkState?.status))}; recorded ${checks.length} checks, passed ${checks.length - failed.length}, failed or unavailable ${failed.length}.</p>` +
    (failed.length ? '<p class="warning">The report is marked PASS, but these checks failed or are unavailable. Review this inconsistency.</p>' + table(['Checks', 'Status', 'Actual', 'Target', 'Residual', 'Tolerance', 'Source'], checkRows)
      : `<p>${checks.length ? 'No failed checks are recorded.' : 'No check details are recorded, so coverage cannot be verified.'}</p>`))}
${section('Sources and validation scope', table(['Object', 'Field or ID', 'Source record'], sources) + '<p>Values come from the DWSIM readback for this run; inputs come from the run snapshot. The check summary includes recorded checks only. No global mass, element or energy checks are added when boundary data are absent. Boundary tables display data and residuals; they do not replace engineering checks.</p><p>Passing checks establish that the recorded conditions were met. Property parameters, reaction models and operating ranges still need engineering validation. Native reopen status is shown as recorded. This document does not run the solver or modify the project.</p>')}
</body></html>`;
}
