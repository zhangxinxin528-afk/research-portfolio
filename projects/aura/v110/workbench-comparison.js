const finite = value => typeof value === 'number' && Number.isFinite(value);
const unique = values => [...new Set(values)];
const resultReady = report => report?.status === 'PASS' && report.result;
const value = number => finite(number) ? number : null;
const fieldLabels = {
  temperatureK: 'Feed temperature / K', pressurePa: 'Feed absolute pressure / Pa', massFlowKgPerS: 'Mass flow / kg/s',
  outletTemperatureK: 'Outlet temperature / K', heatDutyW: 'Heat duty / W', pressureDropPa: 'Pressure drop / Pa',
  outletPressurePa: 'Outlet absolute pressure / Pa', pressureIncreasePa: 'Pressure rise / Pa', efficiencyPercent: 'Efficiency / %',
  conversionPercent: 'Specified conversion / %', hotPressureDropPa: 'Hot-side pressure drop / Pa', coldPressureDropPa: 'Cold-side pressure drop / Pa',
  volumeM3: 'Reactor volume / m³', reactionSetId: 'Reaction set', phase: 'Reaction phase', reactiveCompounds: 'Reactive compounds',
  type: 'Equipment type', mode: 'Calculation mode', pressureBehavior: 'Pressure rule',
};
const names = {
  feed: 'Feed', product: 'Product', heater: 'Heating / cooling', pump: 'Pump', valve: 'Valve', mixer: 'Mixer',
  flash: 'Vapor–liquid separator', heat_exchanger: 'Heat exchanger', conversion_reactor: 'Conversion reactor',
  three_phase_separator: 'Three-phase separator',
  pfr: 'Plug-flow reactor', cstr: 'Stirred-tank reactor', equilibrium_reactor: 'Equilibrium reactor', gibbs_reactor: 'Gibbs reactor',
  outlet_pressure: 'Specified outlet pressure', pressure_drop: 'Specified pressure drop', pressure_increase: 'Specified pressure rise',
  heat_duty: 'Specified heat duty', outlet_temperature: 'Specified outlet temperature', isothermal: 'Isothermal', equilibrium: 'Equilibrium', minimum: 'Lowest inlet pressure',
  adiabatic: 'Adiabatic', 'outlet-temperature': 'Imposed outlet temperature',
  in: 'Inlet', out: 'Outlet', vapor: 'Vapor outlet', liquid: 'Liquid outlet',
  'water-steam': 'Steam Tables', nrtl: 'NRTL', 'peng-robinson': 'Peng–Robinson',
};
const tag = (report, collection, id) => report?.identity?.projectSnapshot?.[collection]?.find(item => item.id === id)?.tag ?? id;
function describeInput(path, reportA, reportB) {
  const [collection, id, field, key, compound] = path.split('.');
  if (collection === 'units') {
    const label = key === 'massFractions' ? `${compound} Mass fraction` : fieldLabels[key ?? field] ?? key ?? field;
    return `${tag(reportB, collection, id) === id ? tag(reportA, collection, id) : tag(reportB, collection, id)} · ${label}`;
  }
  if (collection === 'streams') return `${tag(reportB, collection, id) === id ? tag(reportA, collection, id) : tag(reportB, collection, id)} · ${field === 'source' ? 'Upstream ' : 'Downstream '}${key === 'unitId' ? 'Equipment' : 'Port'}`;
  if (['reactions', 'reactionSets'].includes(collection)) {
    const name = (reportB.identity?.projectSnapshot?.[collection] ?? reportA.identity?.projectSnapshot?.[collection])?.find(item => item.id === id)?.name ?? id;
    return `${name} · ${path.split('.').slice(2).join('.')}`;
  }
  return ({ propertyMethod: 'Property method', compounds: 'Selected compounds' })[path] ?? path.replace('thermo.nrtl.', 'NRTL · ');
}
function inputDisplay(path, value, report) {
  if (path.startsWith('streams.') && path.endsWith('.unitId') && value != null) return tag(report, 'units', value);
  return typeof value === 'string' ? names[value] ?? value : value;
}

function inputFields(report) {
  const model = report?.identity?.inputSnapshot ?? report?.identity?.projectSnapshot;
  if (!model) return {};
  const keyed = (items, keys) => Object.fromEntries((items ?? []).map(item => [item.id,
    Object.fromEntries(keys.map(key => [key, item[key]]))]));
  const fields = {};
  function walk(item, path) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      for (const [key, child] of Object.entries(item)) walk(child, path ? `${path}.${key}` : key);
    } else fields[path] = item;
  }
  walk({ propertyMethod: model.propertyMethod, compounds: [...model.compounds].sort(),
    ...(model.thermo?.nrtl ? { thermo: { nrtl: model.thermo.nrtl } } : {}),
    units: keyed(model.units, ['type', 'spec']), streams: keyed(model.streams, ['source', 'target']),
    reactions: keyed(model.reactions, ['type', 'baseCompound', 'stoichiometry', 'phase', 'basis', 'forward', 'reverse', 'temperatureRangeK', 'equilibriumConstant']),
    reactionSets: keyed(model.reactionSets, ['reactionIds']) }, '');
  return fields;
}

/** Compare stored reports only; never applies inputs or starts the engine. Delta is B minus A. */
export function compareReports(reportA, reportB) {
  const first = inputFields(reportA), second = inputFields(reportB);
  const inputs = unique([...Object.keys(first), ...Object.keys(second)]).sort()
    .filter(path => JSON.stringify(first[path]) !== JSON.stringify(second[path]))
    .map(path => ({ path, label: describeInput(path, reportA, reportB), a: first[path] ?? null, b: second[path] ?? null,
      displayA: inputDisplay(path, first[path] ?? null, reportA), displayB: inputDisplay(path, second[path] ?? null, reportB) }));
  const output = { streams: [], units: [], inputs };
  if (!resultReady(reportA) || !resultReady(reportB)) return output;

  function append(collection, id, field, unit, a, b) {
    a = value(a); b = value(b);
    if (a === null && b === null) return;
    const tag = report => report.identity?.projectSnapshot?.[collection]?.find(item => item.id === id)?.tag ?? id;
    output[collection].push({ id, tagA: tag(reportA), tagB: tag(reportB), field, unit, a, b,
      delta: a === null || b === null ? null : b - a });
  }
  for (const id of unique([...Object.keys(reportA.result.streams), ...Object.keys(reportB.result.streams)])) {
    const a = reportA.result.streams[id], b = reportB.result.streams[id];
    for (const [key, field, unit] of [
      ['temperatureK', 'Temperature', 'K'], ['pressurePa', 'Absolute pressure', 'Pa'],
      ['massFlowKgPerS', 'Mass flow', 'kg/s'], ['molarFlowMolPerS', 'Molar flow', 'mol/s'],
      ['vaporMoleFraction', 'Vapor mole fraction', 'mol/mol'], ['enthalpyKJPerKg', 'Specific enthalpy', 'kJ/kg'],
    ]) append('streams', id, field, unit, a?.[key], b?.[key]);
    const compounds = unique([...Object.keys(a?.massFractions ?? {}), ...Object.keys(b?.massFractions ?? {})]);
    for (const compound of compounds) {
      append('streams', id, `${compound} Mass fraction`, 'kg/kg', a?.massFractions?.[compound], b?.massFractions?.[compound]);
      append('streams', id, `${compound} Mole fraction`, 'mol/mol', a?.composition?.[compound]?.moleFraction, b?.composition?.[compound]?.moleFraction);
    }
  }
  for (const id of unique([...Object.keys(reportA.result.units), ...Object.keys(reportB.result.units)])) {
    const a = reportA.result.units[id], b = reportB.result.units[id];
    // Reusing an ID for another equipment type does not make its results comparable.
    if (a && b && a.type !== b.type) continue;
    for (const [key, field, unit] of [
      ['heatDutyKW', 'Heat duty', 'kW'], ['powerKW', 'Shaft power', 'kW'], ['heatLossKW', 'Heat loss', 'kW'],
      ['outletTemperatureK', 'Outlet temperature', 'K'], ['outletPressurePa', 'Outlet absolute pressure', 'Pa'],
      ['pressureDropPa', 'Pressure drop', 'Pa'], ['pressureIncreasePa', 'Pressure rise', 'Pa'],
      ['efficiencyPercent', 'Efficiency', '%'], ['actualConversionPercent', 'Actual conversion', '%'],
      ['hotOutletTemperatureK', 'Hot-side outlet temperature', 'K'], ['coldOutletTemperatureK', 'Cold-side outlet temperature', 'K'],
      ['hotPressureDropPa', 'Hot-side pressure drop', 'Pa'], ['coldPressureDropPa', 'Cold-side pressure drop', 'Pa'],
    ]) append('units', id, field, unit, a?.[key], b?.[key]);
  }
  return output;
}
