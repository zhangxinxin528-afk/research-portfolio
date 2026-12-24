import { compounds, flashPT, flashPH } from './browser-thermo.js';

export const browserSupportedUnits = ['feed', 'product', 'heater', 'mixer', 'valve', 'heat_exchanger', 'flash', 'splitter'];
export const browserCapabilities = { version: 'lunaV0.1', releaseState: 'migration-preview', units: browserSupportedUnits,
  compounds: Object.keys(compounds), propertyMethods: ['peng-robinson'],
  features: ['flowsheet-editor', 'browser-worker', 'local-projects', 'import-export', 'undo-redo', 'run-history', 'balance-report', 'sensitivity', 'design-spec', 'davies', 'nacl-correlation'],
  pendingUnits: ['pump', 'recycle', 'distillation_column', 'compressor', 'expander', 'conversion_reactor', 'solids_separator'],
  pendingPropertyMethods: ['water-steam', 'nrtl', 'suspended-solids'] };
const sum = values => values.reduce((a, b) => a + b, 0);
const map = (values, fn) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, fn(value, key)]));

function stream(temperatureK, pressurePa, massFlowKgPerS, massFractions, equilibrium) {
  const mw = 1 / sum(Object.entries(massFractions).map(([id, fraction]) => fraction / compounds[id].mw));
  const moleFractions = map(massFractions, (fraction, id) => fraction * mw / compounds[id].mw);
  const value = equilibrium ?? flashPT({ temperatureK, pressurePa, moleFractions });
  const beta = value.vaporMoleFraction;
  const vaporMassFlowKgPerS = beta === 0 ? 0 : massFlowKgPerS * beta * value.vapor.molecularWeightKgPerKmol / mw;
  return { temperatureK, pressurePa, massFlowKgPerS, molarFlowMolPerS: massFlowKgPerS * 1000 / mw,
    massFractions, composition: map(massFractions, (fraction, id) => ({ moleFraction: moleFractions[id], massFraction: fraction,
      massFlowKgPerS: massFlowKgPerS * fraction, molarFlowMolPerS: massFlowKgPerS * fraction * 1000 / compounds[id].mw })),
    vaporMoleFraction: beta, liquidMoleFraction: 1 - beta, enthalpyKJPerKg: value.enthalpyKJPerKg,
    vaporMassFlowKgPerS, liquidMassFlowKgPerS: massFlowKgPerS - vaporMassFlowKgPerS,
    densityKgPerM3: 1 / ((beta ? vaporMassFlowKgPerS / massFlowKgPerS / value.vapor.densityKgPerM3 : 0)
      + (beta < 1 ? (1 - vaporMassFlowKgPerS / massFlowKgPerS) / value.liquid.densityKgPerM3 : 0)),
    equilibrium: value };
}
function ph(input, pressurePa, target, massFlowKgPerS = input.massFlowKgPerS, massFractions = input.massFractions) {
  const mw = 1 / sum(Object.entries(massFractions).map(([id, fraction]) => fraction / compounds[id].mw));
  const equilibrium = flashPH({ pressurePa, enthalpyKJPerKg: target,
    moleFractions: map(massFractions, (fraction, id) => fraction * mw / compounds[id].mw) });
  return stream(equilibrium.temperatureK, pressurePa, massFlowKgPerS, massFractions, equilibrium);
}
function phaseOutlet(input, name) {
  const phase = input.equilibrium[name];
  const massFlow = input[`${name}MassFlowKgPerS`];
  if (!phase) return { ...input, massFlowKgPerS: 0, molarFlowMolPerS: 0, vaporMassFlowKgPerS: 0, liquidMassFlowKgPerS: 0,
    enthalpyKJPerKg: null, vaporMoleFraction: null, liquidMoleFraction: null,
    composition: map(input.composition, value => ({ ...value, massFlowKgPerS: 0, molarFlowMolPerS: 0 })), absentPhase: true };
  const massFractions = map(input.massFractions, (_, id) => phase.moleFractions[id] * compounds[id].mw / phase.molecularWeightKgPerKmol);
  const beta = name === 'vapor' ? 1 : 0;
  return stream(input.temperatureK, input.pressurePa, massFlow, massFractions,
    { ...input.equilibrium, vaporMoleFraction: beta, liquid: beta ? null : phase, vapor: beta ? phase : null,
      enthalpyKJPerKg: phase.enthalpyKJPerKg, liquidMoleFractions: beta ? null : phase.moleFractions, vaporMoleFractions: beta ? phase.moleFractions : null });
}

export function solveBrowserProject(project) {
  if (project.propertyMethod !== 'peng-robinson' || project.compounds.some(id => !compounds[id])) throw new Error('This property method or compound is awaiting browser migration.');
  if (project.units.some(unit => !browserSupportedUnits.includes(unit.type))) throw new Error('This equipment is awaiting browser migration.');
  const streams = {}, units = {}, checks = [];
  const check = (id, actual, tolerance, details) => checks.push({ id, label: details, status: Number.isFinite(actual) && Math.abs(actual) <= tolerance ? 'PASS' : 'FAIL', actual, tolerance, details });
  const incoming = unit => project.streams.filter(s => s.target.unitId === unit.id);
  const outgoing = unit => project.streams.filter(s => s.source.unitId === unit.id);
  const emit = (unit, port, value) => { for (const edge of outgoing(unit).filter(s => s.source.port === port)) streams[edge.id] = value; };
  let remaining = [...project.units];
  while (remaining.length) {
    const ready = remaining.filter(unit => incoming(unit).every(edge => streams[edge.id]));
    if (!ready.length) throw new Error('The browser solver requires a connected acyclic flowsheet. Recycle migration is pending.');
    for (const unit of ready) {
      const spec = unit.spec, edges = incoming(unit), inputs = edges.map(edge => streams[edge.id]);
      const input = port => streams[edges.find(edge => edge.target.port === port).id];
      let output, heatDutyKW = 0;
      switch (unit.type) {
        case 'feed': output = stream(spec.temperatureK, spec.pressurePa, spec.massFlowKgPerS, spec.massFractions); emit(unit, 'out', output); break;
        case 'product': break;
        case 'mixer': {
          const flow = sum(inputs.map(s => s.massFlowKgPerS));
          const fractions = Object.fromEntries(project.compounds.map(id => [id, sum(inputs.map(s => s.massFlowKgPerS * s.massFractions[id])) / flow]));
          const enthalpy = sum(inputs.map(s => s.massFlowKgPerS * s.enthalpyKJPerKg)) / flow;
          output = ph(inputs[0], Math.min(...inputs.map(s => s.pressurePa)), enthalpy, flow, fractions); emit(unit, 'out', output); break;
        }
        case 'heater': {
          const feed = inputs[0], pressure = feed.pressurePa - spec.pressureDropPa;
          output = spec.mode === 'outlet_temperature' ? stream(spec.outletTemperatureK, pressure, feed.massFlowKgPerS, feed.massFractions)
            : ph(feed, pressure, feed.enthalpyKJPerKg + spec.heatDutyW / 1000 / feed.massFlowKgPerS);
          heatDutyKW = feed.massFlowKgPerS * (output.enthalpyKJPerKg - feed.enthalpyKJPerKg); emit(unit, 'out', output); break;
        }
        case 'valve': output = ph(inputs[0], spec.mode === 'outlet_pressure' ? spec.outletPressurePa : inputs[0].pressurePa - spec.pressureDropPa, inputs[0].enthalpyKJPerKg); emit(unit, 'out', output); break;
        case 'splitter': {
          for (const [port, fraction] of [['out1', spec.splitFraction], ['out2', 1 - spec.splitFraction]]) {
            const feed = inputs[0]; emit(unit, port, { ...feed, massFlowKgPerS: feed.massFlowKgPerS * fraction, molarFlowMolPerS: feed.molarFlowMolPerS * fraction,
              vaporMassFlowKgPerS: feed.vaporMassFlowKgPerS * fraction, liquidMassFlowKgPerS: feed.liquidMassFlowKgPerS * fraction,
              composition: map(feed.composition, value => ({ ...value, massFlowKgPerS: value.massFlowKgPerS * fraction, molarFlowMolPerS: value.molarFlowMolPerS * fraction })) });
          } break;
        }
        case 'heat_exchanger': {
          const hot = input('hot_in'), cold = input('cold_in');
          const hotPressure = hot.pressurePa - spec.hotPressureDropPa, coldPressure = cold.pressurePa - spec.coldPressureDropPa;
          const hotOut = spec.mode === 'hot_outlet_temperature' ? stream(spec.hotOutletTemperatureK, hotPressure, hot.massFlowKgPerS, hot.massFractions)
            : ph(hot, hotPressure, hot.enthalpyKJPerKg - spec.heatDutyW / 1000 / hot.massFlowKgPerS);
          const duty = hot.massFlowKgPerS * (hot.enthalpyKJPerKg - hotOut.enthalpyKJPerKg);
          const coldOut = ph(cold, coldPressure, cold.enthalpyKJPerKg + duty / cold.massFlowKgPerS);
          if (hot.temperatureK < coldOut.temperatureK - 1e-6 || hotOut.temperatureK < cold.temperatureK - 1e-6) throw new Error('Heat exchanger specification causes a countercurrent temperature cross.');
          emit(unit, 'hot_out', hotOut); emit(unit, 'cold_out', coldOut); units[unit.id] = { heatDutyKW: duty, heatLossKW: 0 }; break;
        }
        case 'flash': emit(unit, 'vapor', phaseOutlet(inputs[0], 'vapor')); emit(unit, 'liquid', phaseOutlet(inputs[0], 'liquid')); break;
      }
      units[unit.id] ??= { heatDutyKW, calculated: true };
      if (unit.type !== 'feed' && unit.type !== 'product') {
        const outputs = outgoing(unit).map(edge => streams[edge.id]);
        check(`${unit.id}.mass`, sum(inputs.map(s => s.massFlowKgPerS)) - sum(outputs.map(s => s.massFlowKgPerS)), 1e-8, `${unit.tag}: material conservation (kg/s)`);
        check(`${unit.id}.energy`, sum(inputs.map(s => s.massFlowKgPerS * s.enthalpyKJPerKg)) + heatDutyKW - sum(outputs.map(s => s.massFlowKgPerS * s.enthalpyKJPerKg)), 1e-5, `${unit.tag}: energy conservation (kW)`);
        for (const id of project.compounds) check(`${unit.id}.${id}`, sum(inputs.map(s => s.composition[id].massFlowKgPerS)) - sum(outputs.map(s => s.composition[id].massFlowKgPerS)), 1e-8, `${unit.tag}: ${id} conservation (kg/s)`);
      }
    }
    remaining = remaining.filter(unit => !ready.includes(unit));
  }
  for (const [id, value] of Object.entries(streams)) {
    check(`${id}.equilibrium`, value.equilibrium.equilibriumResidual, 1e-8, `${id}: PR fugacity iteration residual`);
    check(`${id}.composition`, sum(Object.values(value.massFractions)) - 1, 1e-8, `${id}: mass fractions sum to one`);
  }
  const failed = checks.filter(c => c.status === 'FAIL').length;
  const result = { streams, units, thermo: { propertyMethod: 'peng-robinson',
    molecularWeightsKgPerKmol: map(compounds, c => c.mw), binaryParameters: { 'Methane/Ethane': -.0033, 'Methane/Propane': .0119, 'Ethane/Propane': .0011 } } };
  return { status: failed ? 'CHECK_FAILED' : 'PASS', result: failed ? null : result,
    diagnosticReadback: failed ? result : undefined, checkState: { status: failed ? 'FAIL' : 'PASS', passed: checks.length - failed, failed, checks },
    executionState: { status: failed ? 'error' : 'completed', engine: 'Browser JavaScript · PR', browserLocal: true }, resultStale: false,
    limitations: ['PR methane/ethane/propane only, 180–420 K, 0.1–50 bar absolute.', 'Numerical comparison with DWSIM is not experimental validation.',
      'Liquid density currently uses untranslated PR EOS; pumps are pending migration.', 'No LLE, solids, electrolytes, reactions or distillation in this calculation core yet.'] };
}
