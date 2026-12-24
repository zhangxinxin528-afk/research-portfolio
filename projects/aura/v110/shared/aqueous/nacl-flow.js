import { naclPressureCaloric, naclPressureSource } from './nacl-pressure.js';
import { naclArcherData } from './nacl-archer-source.js';
import { calculateNaclBoiling } from './nacl-boiling.js';
import { liquidWaterDerivatives, vaporWaterDerivatives } from './water-dielectric.js';
import { waterIf97, waterIf97Source } from './water-if97.js';
import { solveProcessRoot } from './caloric.js';

export const NACL_FLOW_MODEL = 'NaCl-Archer1992-IF97-pressure-v2';
export const NACL_FLOW_REFERENCE = 'IF97-water+Archer1992-NaCl-solid-H0-at-298.15K-100kPa';
export const NACL_FLOW_SOURCE = { ...naclPressureSource, id: NACL_FLOW_MODEL,
  experimentalHoldoutVerified: false, water: waterIf97Source,
  reference: 'IF97 water; anhydrous halite enthalpy zero at 298.15 K and 100000 Pa; Archer dissolution enthalpy/entropy anchor with the existing pressure corrections.',
  referenceState: { water: 'IF97 saturated liquid triple-point internal energy and entropy zero',
    halite: { temperatureK: naclArcherData.referenceTemperatureK, pressurePa: naclArcherData.referencePressurePa, enthalpyJPerMol: 0 },
    dissolvedNaCl: 'Existing Archer source dissolution Gibbs/entropy anchor and complete solution excess enthalpy.' },
  molarMassBasis: { waterKgPerMol: naclArcherData.waterMolarMassKg, naclFormulaKgPerMol: naclArcherData.saltMolarMassKg } };
export const NACL_FLOW_PORTS = {
  feed: { inputs: [], outputs: ['out'] }, product: { inputs: ['in'], outputs: [] },
  mixer: { inputs: ['in1', 'in2'], outputs: ['out'] }, splitter: { inputs: ['in'], outputs: ['out1', 'out2'] },
  solids_separator: { inputs: ['in'], outputs: ['fluid', 'solids'] },
  crystallizer: { inputs: ['in'], outputs: ['out'] }, vacuum_boiling: { inputs: ['in'], outputs: ['liquid', 'vapor'] },
};
const specFields = {
  feed: ['temperatureK', 'pressurePa', 'waterKgPerS', 'totalNaClMolPerS'], product: [],
  mixer: ['outletPressurePa'], splitter: ['splitFraction'], solids_separator: ['solidRecoveryPercent', 'liquidRecoveryPercent'],
  crystallizer: ['outletTemperatureK', 'heatDutyW'], vacuum_boiling: ['pressurePa', 'waterRemovalKgPerS', 'heatDutyW'],
};
const flowFields = ['id', 'temperatureK', 'pressurePa', 'liquidWaterKgPerS', 'dissolvedNaClMolPerS', 'solidHaliteMolPerS', 'vaporWaterKgPerS'];
const sum = values => values.reduce((a, b) => a + b, 0);
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const nonnegative = values => values.every(value => Number.isFinite(value) && value >= 0);
function checkRange(temperatureK, pressurePa) {
  const r = NACL_FLOW_SOURCE.range;
  if (!(temperatureK >= r.temperatureK[0] && temperatureK <= r.temperatureK[1]
    && pressurePa >= r.pressurePa[0] && pressurePa <= r.pressurePa[1]))
    fail('NACL_FLOW_DOMAIN', 'NaCl flow requires 298.15–370 K and 10000–100000 Pa; mixed salts, hydrates and bound water are outside this source model.');
}

// Rates are evaluated on a fixed 1 s calculation basis, not a residence time.
export function makeNaclFlow(spec) {
  for (const key of Object.keys(spec)) if (!flowFields.includes(key)) fail('NACL_FLOW_SPEC', `Unsupported flow quantity ${key}; no additional salt, hydrate or bound-water data are implied.`);
  const { id, temperatureK, pressurePa, liquidWaterKgPerS,
    dissolvedNaClMolPerS = 0, solidHaliteMolPerS = 0, vaporWaterKgPerS = 0 } = spec;
  checkRange(temperatureK, pressurePa);
  if (!nonnegative([liquidWaterKgPerS, dissolvedNaClMolPerS, solidHaliteMolPerS, vaporWaterKgPerS]))
    fail('NACL_FLOW_RATES', 'Water and formula-unit salt rates must be finite and nonnegative.');
  if (liquidWaterKgPerS === 0 && dissolvedNaClMolPerS !== 0)
    fail('NACL_FLOW_SOLVENT', 'Dissolved NaCl requires liquid water; dry salt is anhydrous halite.');
  const liquid = liquidWaterKgPerS > 0 ? naclPressureCaloric.properties({ temperatureK, pressurePa,
    waterKg: liquidWaterKgPerS, saltMol: dissolvedNaClMolPerS, solidSaltMol: solidHaliteMolPerS }) : null;
  if (liquid) {
    const equilibrium = naclPressureCaloric.equilibrate({ temperatureK, pressurePa,
      waterKg: liquidWaterKgPerS, totalSaltMol: dissolvedNaClMolPerS + solidHaliteMolPerS });
    if (Math.abs(equilibrium.saltMol - dissolvedNaClMolPerS) > 1e-10 * Math.max(1, dissolvedNaClMolPerS + solidHaliteMolPerS))
      fail('NACL_FLOW_PHASE_EQUILIBRIUM', 'The supplied dissolved/halite split is inconsistent with the declared equilibrium NaCl model.');
    if (liquid.waterChemicalPotentialJPerKg - vaporWaterDerivatives(temperatureK, pressurePa).gibbs[0] > 1e-6)
      fail('NACL_FLOW_LIQUID_STABILITY', 'The declared liquid is above its source-model boiling boundary; use a liquid/vapor vessel instead.');
  }
  const solid = naclPressureCaloric.standard(temperatureK, pressurePa).solid;
  const vapor = vaporWaterKgPerS > 0 ? waterIf97(temperatureK, pressurePa, 'vapor') : null;
  if (vapor && (liquid || solidHaliteMolPerS > 0))
    fail('NACL_FLOW_PHASE_SCOPE', 'Use separate mother-liquor, crystal and pure-water vapor edges; combined vapor/slurry or entrained crystal streams are not supported.');
  const solidH = solidHaliteMolPerS * solid.enthalpyJPerMol;
  const vaporH = vaporWaterKgPerS * (vapor?.enthalpyJPerKg ?? 0);
  const enthalpyFlowW = (liquid?.enthalpyJ ?? solidH) + vaporH;
  const fixedCompositionHeatCapacityFlowWPerK = (liquid?.heatCapacityJPerK ?? solidHaliteMolPerS * solid.heatCapacityJPerMolK)
    + vaporWaterKgPerS * (vapor?.heatCapacityJPerKgK ?? 0);
  const liquidWaterH = liquid ? liquidWaterKgPerS * liquidWaterDerivatives(temperatureK, pressurePa).enthalpyJPerKg : 0;
  const standardSoluteH = dissolvedNaClMolPerS * (liquid?.standard.solute.enthalpyJPerMol ?? 0);
  return { schemaVersion: 1, id, model: NACL_FLOW_MODEL, referenceId: NACL_FLOW_REFERENCE, temperatureK, pressurePa,
    liquidWaterKgPerS, dissolvedNaClMolPerS, solidHaliteMolPerS, vaporWaterKgPerS,
    molarBasis: 'NaCl formula units: one mole corresponds to one mole Na+ and one mole Cl−, not neutral undissociated NaCl.',
    enthalpyFlowW, fixedCompositionHeatCapacityFlowWPerK,
    enthalpyContributionsW: { liquidWater: liquidWaterH, standardDissolvedNaCl: standardSoluteH,
      solutionExcess: (liquid?.enthalpyJ ?? 0) - liquidWaterH - standardSoluteH - (liquid ? solidH : 0), halite: solidH, vaporWater: vaporH },
    saturationIndex: dissolvedNaClMolPerS > 0 ? liquid.saturationIndex : null,
    source: NACL_FLOW_SOURCE, calculationBasisTimeS: 1, density: { status: 'UNAVAILABLE', reason: 'A source-qualified bulk slurry volume model is not supplied by this adapter.' } };
}

export function naclFlowTotals(flow) {
  const water = flow.liquidWaterKgPerS + flow.vaporWaterKgPerS;
  const salt = flow.dissolvedNaClMolPerS + flow.solidHaliteMolPerS;
  const waterMol = water / naclArcherData.waterMolarMassKg;
  return { waterKgPerS: water, naclFormulaMolPerS: salt,
    massFlowKgPerS: water + salt * naclArcherData.saltMolarMassKg,
    elementMolPerS: { H: 2 * waterMol, O: waterMol, Na: salt, Cl: salt },
    chargeMolPerS: 0, enthalpyFlowW: flow.enthalpyFlowW };
}

function equilibratedState({ temperatureK, pressurePa, waterKgPerS, totalNaClMolPerS }) {
  checkRange(temperatureK, pressurePa);
  if (!(Number.isFinite(waterKgPerS) && waterKgPerS > 0 && Number.isFinite(totalNaClMolPerS) && totalNaClMolPerS >= 0))
    fail('NACL_FLOW_FEED', 'Equilibrium liquid feed requires positive water flow and nonnegative NaCl formula-unit flow.');
  return naclPressureCaloric.equilibrate({ temperatureK, pressurePa, waterKg: waterKgPerS, totalSaltMol: totalNaClMolPerS });
}
function equilibratedFlow(spec) {
  const { id, temperatureK, pressurePa, waterKgPerS } = spec, state = equilibratedState(spec);
  return makeNaclFlow({ id, temperatureK, pressurePa, liquidWaterKgPerS: waterKgPerS,
    dissolvedNaClMolPerS: state.saltMol, solidHaliteMolPerS: state.solidSaltMol });
}
async function thermalFlow(spec, targetEnthalpyFlowW) {
  const evaluate = temperatureK => ({ temperatureK,
    residual: equilibratedState({ ...spec, temperatureK }).enthalpyJ - targetEnthalpyFlowW });
  const endpoints = NACL_FLOW_SOURCE.range.temperatureK.map(evaluate);
  if (endpoints.every(point => Math.abs(point.residual) > 1e-7) && endpoints[0].residual * endpoints[1].residual > 0)
    fail('NACL_FLOW_ENERGY_DOMAIN', `${spec.id}: the requested enthalpy has no root in 298.15–370 K; endpoint residuals are ${endpoints.map(p => p.residual).join(', ')} W.`);
  const solved = await solveProcessRoot(evaluate, NACL_FLOW_SOURCE.range.temperatureK, 1e-7);
  return equilibratedFlow({ ...spec, temperatureK: solved.temperatureK });
}
const scaledFlow = (flow, fraction, id, solidFraction = fraction) => makeNaclFlow({ id, temperatureK: flow.temperatureK, pressurePa: flow.pressurePa,
  liquidWaterKgPerS: flow.liquidWaterKgPerS * fraction, dissolvedNaClMolPerS: flow.dissolvedNaClMolPerS * fraction,
  solidHaliteMolPerS: flow.solidHaliteMolPerS * solidFraction, vaporWaterKgPerS: flow.vaporWaterKgPerS * fraction });
function requireLiquid(flow) {
  if (flow.vaporWaterKgPerS > 0) fail('NACL_FLOW_VAPOR_INLET', 'Incoming vapor mixing/filtering or vapor-fed thermal units are not supported by the initial NaCl flow provider.');
  if (!(flow.liquidWaterKgPerS > 0)) fail('NACL_FLOW_LIQUID_INLET', 'This NaCl operation requires incoming liquid water.');
}
function balance(inlets, outlets, heatDutyW) {
  const a = inlets.map(naclFlowTotals), b = outlets.map(naclFlowTotals);
  const row = (name, incoming, outgoing, atol, rtol = 1e-10) => {
    const residual = outgoing - incoming, bound = atol + rtol * Math.max(Math.abs(incoming), Math.abs(outgoing));
    return { name, incoming, outgoing, residual, bound, pass: Number.isFinite(residual) && Math.abs(residual) <= bound };
  };
  return [row('Water kg/s', sum(a.map(x => x.waterKgPerS)), sum(b.map(x => x.waterKgPerS)), 1e-12),
    row('NaCl formula mol/s', sum(a.map(x => x.naclFormulaMolPerS)), sum(b.map(x => x.naclFormulaMolPerS)), 1e-11),
    row('Mass kg/s', sum(a.map(x => x.massFlowKgPerS)), sum(b.map(x => x.massFlowKgPerS)), 1e-12),
    ...['H', 'O', 'Na', 'Cl'].map(e => row(e + ' mol/s', sum(a.map(x => x.elementMolPerS[e])), sum(b.map(x => x.elementMolPerS[e])), 1e-10)),
    row('Complete energy W', sum(a.map(x => x.enthalpyFlowW)) + heatDutyW, sum(b.map(x => x.enthalpyFlowW)), 1e-6)];
}

export async function calculateNaclFlowUnit(unit, incoming = {}) {
  const ports = NACL_FLOW_PORTS[unit.type];
  if (!ports) fail('NACL_FLOW_UNIT', `Unsupported NaCl flow unit: ${unit.type}.`);
  const spec = unit.spec ?? {};
  for (const key of Object.keys(spec)) if (!specFields[unit.type].includes(key))
    fail('NACL_FLOW_SPEC', `${unit.id}: unsupported specification ${key}; only the advertised binary NaCl model is available.`);
  const inlets = ports.inputs.map(port => incoming[port]);
  if (inlets.some(flow => !flow)) fail('NACL_FLOW_INLET', `${unit.id}: supply each advertised inlet port.`);
  for (const flow of inlets) if (flow.model !== NACL_FLOW_MODEL || flow.referenceId !== NACL_FLOW_REFERENCE)
    fail('NACL_FLOW_REFERENCE', 'All connected streams must use the same source-qualified NaCl caloric model and reference.');
  let outputs = {}, heatDutyW = 0, processChecks = [];
  if (unit.type === 'feed') outputs.out = equilibratedFlow({ id: unit.id + ':out', ...spec });
  else if (unit.type === 'product') return { id: unit.id, type: unit.type, inlet: inlets[0], outputs, heatDutyW, checks: [] };
  else if (unit.type === 'splitter' || unit.type === 'solids_separator') {
    if (unit.type === 'splitter') {
      if (!(spec.splitFraction >= 0 && spec.splitFraction <= 1)) fail('NACL_FLOW_SPLIT', 'Specify a split fraction from zero to one.');
      outputs = { out1: scaledFlow(inlets[0], spec.splitFraction, unit.id + ':out1'),
        out2: scaledFlow(inlets[0], 1 - spec.splitFraction, unit.id + ':out2') };
    } else {
      requireLiquid(inlets[0]);
      if (![spec.solidRecoveryPercent, spec.liquidRecoveryPercent].every(value => Number.isFinite(value) && value >= 0 && value <= 100))
        fail('NACL_FLOW_FILTER', 'Specify crystal recovery and liquid recovery percentages from zero to100.');
      const liquid = spec.liquidRecoveryPercent / 100, solid = spec.solidRecoveryPercent / 100;
      outputs = { fluid: scaledFlow(inlets[0], liquid, unit.id + ':fluid', 1 - solid),
        solids: scaledFlow(inlets[0], 1 - liquid, unit.id + ':solids', solid) };
    }
  } else if (unit.type === 'mixer') {
    inlets.forEach(requireLiquid);
    const pressurePa = spec.outletPressurePa ?? Math.min(...inlets.map(flow => flow.pressurePa));
    if (pressurePa > Math.min(...inlets.map(flow => flow.pressurePa))) fail('NACL_FLOW_PRESSURE', 'A passive mixer cannot raise the incoming pressure.');
    const waterKgPerS = sum(inlets.map(flow => flow.liquidWaterKgPerS));
    const totalNaClMolPerS = sum(inlets.map(flow => flow.dissolvedNaClMolPerS + flow.solidHaliteMolPerS));
    const target = sum(inlets.map(flow => flow.enthalpyFlowW));
    outputs.out = await thermalFlow({ id: unit.id + ':out', pressurePa, waterKgPerS, totalNaClMolPerS }, target);
  } else if (unit.type === 'crystallizer') {
    const inlet = inlets[0]; requireLiquid(inlet);
    if ((spec.outletTemperatureK === undefined) === (spec.heatDutyW === undefined)) fail('NACL_FLOW_SPEC', 'Specify crystallizer temperature or heat duty, not both.');
    const evaluate = temperatureK => equilibratedFlow({ id: unit.id + ':out', temperatureK, pressurePa: inlet.pressurePa,
      waterKgPerS: inlet.liquidWaterKgPerS, totalNaClMolPerS: inlet.dissolvedNaClMolPerS + inlet.solidHaliteMolPerS });
    if (spec.outletTemperatureK !== undefined) {
      outputs.out = evaluate(spec.outletTemperatureK); heatDutyW = outputs.out.enthalpyFlowW - inlet.enthalpyFlowW;
    } else {
      if (!Number.isFinite(spec.heatDutyW)) fail('NACL_FLOW_DUTY', 'Supply a finite heat duty in watts.');
      outputs.out = await thermalFlow({ id: unit.id + ':out', pressurePa: inlet.pressurePa,
        waterKgPerS: inlet.liquidWaterKgPerS, totalNaClMolPerS: inlet.dissolvedNaClMolPerS + inlet.solidHaliteMolPerS },
      inlet.enthalpyFlowW + spec.heatDutyW);
      heatDutyW = spec.heatDutyW;
    }
  } else if (unit.type === 'vacuum_boiling') {
    const inlet = inlets[0]; requireLiquid(inlet);
    if (spec.pressurePa > inlet.pressurePa) fail('NACL_FLOW_PRESSURE', 'A passive vacuum vessel cannot raise the feed pressure.');
    const result = calculateNaclBoiling({ kind: 'nacl-vacuum-boiling', model: NACL_FLOW_MODEL,
      inlet: { temperatureK: inlet.temperatureK, pressurePa: inlet.pressurePa, waterKg: inlet.liquidWaterKgPerS,
        totalSaltMol: inlet.dissolvedNaClMolPerS + inlet.solidHaliteMolPerS }, pressurePa: spec.pressurePa,
      waterRemovalKg: spec.waterRemovalKgPerS, dutyJ: spec.heatDutyW, basisTimeS: 1 });
    outputs.liquid = makeNaclFlow({ id: unit.id + ':liquid', temperatureK: result.temperatureK, pressurePa: result.pressurePa,
      liquidWaterKgPerS: result.product.liquidWaterKg, dissolvedNaClMolPerS: result.product.dissolvedSaltMol, solidHaliteMolPerS: result.product.solidSaltMol });
    outputs.vapor = makeNaclFlow({ id: unit.id + ':vapor', temperatureK: result.temperatureK, pressurePa: result.pressurePa,
      liquidWaterKgPerS: 0, vaporWaterKgPerS: result.vapor.massKg });
    heatDutyW = result.heatDutyW; processChecks = result.checks;
  }
  const checks = unit.type === 'feed' ? [] : balance(inlets, Object.values(outputs), heatDutyW);
  return { id: unit.id, type: unit.type, outputs, heatDutyW, checks: [...checks, ...processChecks] };
}

function orderedGraph(project) {
  if (project.model !== NACL_FLOW_MODEL) fail('NACL_FLOW_MODEL', 'Select the advertised binary NaCl/water pressure caloric model.');
  const byId = new Map(project.units.map(unit => [unit.id, unit]));
  if (!project.units.some(unit => unit.type === 'feed') || !project.units.some(unit => unit.type === 'product'))
    fail('NACL_FLOW_GRAPH', 'A complete continuous graph requires a feed and a product endpoint.');
  if (byId.size !== project.units.length) fail('NACL_FLOW_GRAPH', 'Unit IDs must be unique.');
  if (new Set(project.streams.map(stream => stream.id)).size !== project.streams.length) fail('NACL_FLOW_GRAPH', 'Stream IDs must be unique.');
  const incoming = new Map(project.units.map(unit => [unit.id, []])), outgoing = new Map(project.units.map(unit => [unit.id, []]));
  for (const unit of project.units) if (!NACL_FLOW_PORTS[unit.type]) fail('NACL_FLOW_UNIT', `Unsupported NaCl flow unit: ${unit.type}.`);
  for (const stream of project.streams) {
    const source = byId.get(stream.source.unitId), target = byId.get(stream.target.unitId);
    if (!source || !target || !NACL_FLOW_PORTS[source.type].outputs.includes(stream.source.port) || !NACL_FLOW_PORTS[target.type].inputs.includes(stream.target.port))
      fail('NACL_FLOW_GRAPH', `${stream.id}: connect advertised material ports.`);
    outgoing.get(source.id).push(stream); incoming.get(target.id).push(stream);
  }
  for (const unit of project.units) for (const [direction, connections] of [['inputs', incoming], ['outputs', outgoing]])
    for (const port of NACL_FLOW_PORTS[unit.type][direction]) if (connections.get(unit.id).filter(stream => stream[direction === 'inputs' ? 'target' : 'source'].port === port).length !== 1)
      fail('NACL_FLOW_GRAPH', `${unit.id}.${port}: exactly one stream is required; use a splitter for branching.`);
  const remaining = new Map(project.units.map(unit => [unit.id, incoming.get(unit.id).length]));
  const ready = project.units.filter(unit => remaining.get(unit.id) === 0), order = [];
  while (ready.length) {
    const unit = ready.shift(); order.push(unit);
    for (const stream of outgoing.get(unit.id)) {
      const id = stream.target.unitId; remaining.set(id, remaining.get(id) - 1);
      if (remaining.get(id) === 0) ready.push(byId.get(id));
    }
  }
  if (order.length !== project.units.length) fail('NACL_FLOW_CYCLE', 'The initial NaCl provider supports forward graphs; recycle/cyclic coupling is not yet qualified.');
  return { order, incoming, outgoing };
}

export async function solveNaclFlowProject(project) {
  const graph = orderedGraph(project), streams = {}, units = {};
  for (const unit of graph.order) {
    const incoming = Object.fromEntries(graph.incoming.get(unit.id).map(edge => [edge.target.port, streams[edge.id]]));
    const result = await calculateNaclFlowUnit(unit, incoming); units[unit.id] = result;
    for (const edge of graph.outgoing.get(unit.id)) streams[edge.id] = { ...result.outputs[edge.source.port], id: edge.id };
  }
  const feeds = project.units.filter(unit => unit.type === 'feed').map(unit => units[unit.id].outputs.out);
  const products = project.units.filter(unit => unit.type === 'product').map(unit => units[unit.id].inlet);
  const heatDutyW = sum(Object.values(units).map(unit => unit.heatDutyW));
  const checks = balance(feeds, products, heatDutyW), allChecks = [...checks, ...Object.values(units).flatMap(unit => unit.checks)];
  return { schemaVersion: 1, model: NACL_FLOW_MODEL, referenceId: NACL_FLOW_REFERENCE,
    status: allChecks.every(check => check.pass) ? 'PASS' : 'FAIL', streams, units, heatDutyW, checks,
    equipmentCount: project.units.filter(unit => !['feed', 'product'].includes(unit.type)).length,
    calculationBasisTimeS: 1, source: NACL_FLOW_SOURCE, nativeDwxmzParticipates: false,
    scope: 'Forward continuous equilibrium binary NaCl/water/anhydrous halite flows with complete source-model caloric balances. No mixed salts, input vapor mixing, recycle, bound water, kinetics, particle-size distribution, bulk slurry volume or independent experimental holdout qualification.' };
}
