import { compileEquilibrium, indexDatabase } from './phreeqc-model.js';
import { checkPhreeqcRun, readPhreeqcState, readPhreeqcSpecies } from './phreeqc-checks.js';
import { makePhreeqcStream } from './phreeqc-stream.js';
import { filterPhaseStream, streamTotals } from './streams.js';

export const MIXED_SALT_FLOW_MODEL = 'PHREEQC-Pitzer-continuous-isothermal-v1';
export const MIXED_SALT_FLOW_CONDITION = Object.freeze({ temperatureK: 298.15, pressurePa: 101325 });
const core = new Set(['Na', 'K', 'Mg', 'Ca', 'Cl', 'S', 'S(6)', 'C', 'C(4)']);
const ports = { feed: { in: [], out: ['out'] }, mixer: { in: null, out: ['out'] },
  equilibrium: { in: ['in'], out: ['out'] }, filter: { in: ['in'], out: ['cake', 'filtrate'] }, product: { in: ['in'], out: [] } };
const specs = { feed: ['temperatureK', 'pressurePa', 'waterKgPerS', 'elementMolPerS', 'pH', 'solidMolPerS'],
  mixer: [], equilibrium: ['phases'], filter: ['solidCaptureFraction', 'liquidToCakeFraction'], product: [] };
const fail = (code, message, checks) => { throw Object.assign(new Error(message), { code, checks }); };
const check = (name, actual, expected, bound = 1e-9 * Math.max(1, Math.abs(expected))) =>
  ({ name, actual, expected, bound, pass: Number.isFinite(actual) && Math.abs(actual - expected) <= bound });
const sum = values => values.reduce((a, b) => a + b, 0);
const energy = source => ({ status: 'UNAVAILABLE', value: null, referenceId: null, source,
  reason: 'Native equilibrium delta_h/logK(T) and Pitzer activities do not supply a qualified complete stream enthalpy, solution excess enthalpy or mixing duty.' });
const phaseNames = stream => Object.keys(stream.phaseStream.phases.solid.molarFlowMolPerS);
const totalsOf = state => streamTotals(state.chemistry, state.phaseStream);

function balances(inlets, outlets) {
  const inputs = inlets.map(totalsOf), outputs = outlets.map(totalsOf);
  const elements = new Set([...inputs, ...outputs].flatMap(row => Object.keys(row.elementMolarFlowMolPerS)));
  return [...elements].map(id => check(`${id} total including solvent and hydrated solids`,
    sum(outputs.map(row => row.elementMolarFlowMolPerS[id] ?? 0)), sum(inputs.map(row => row.elementMolarFlowMolPerS[id] ?? 0))))
    .concat(check('Complete species/solvent/solid mass flow', sum(outputs.map(row => row.massFlowKgPerS)), sum(inputs.map(row => row.massFlowKgPerS))),
      check('Closed-stream charge flow', sum(outputs.map(row => row.chargeMolarFlowMolPerS)), sum(inputs.map(row => row.chargeMolarFlowMolPerS))));
}

function phaseRecord(database, name) {
  const record = database.index.phases[name];
  if (!record || /\(g\)$/.test(name) || !record.parsedFormula.elements)
    fail('MIXED_SALT_PHASE', `${name}: a parsed native pure-solid phase record is required.`);
  if (Object.keys(record.parsedFormula.elements).some(id => !['H', 'O', ...core].includes(id)))
    fail('MIXED_SALT_CORE', `${name}: the first provider is limited to the source Pitzer Na/K/Mg/Ca/Cl/sulfate/carbonate core.`);
  return record;
}

function readStream(database, native, phases, id) {
  const state = readPhreeqcState(native.outputs.find(row => row.number === 1));
  const species = readPhreeqcSpecies(native.outputs.find(row => row.number === 2));
  const phaseStates = phases.map(name => ({ name, amountMol: state.values[name], saturationIndex: state.values['si_' + name],
    formula: phaseRecord(database, name).formula, elements: phaseRecord(database, name).parsedFormula.elements }));
  const result = { ...state, species, phases: phaseStates, sources: database.source,
    atomicWeightsKgPerMol: Object.fromEntries(Object.entries(database.index.masters).filter(([, row]) => row.weight !== null)
      .map(([id, row]) => [id, row.weight / 1000])) };
  const ledger = makePhreeqcStream(result, 1), present = new Set(species.filter(row => row.amountMol > 0).map(row => row.id));
  const checks = [check('Native temperature', state.temperatureK, MIXED_SALT_FLOW_CONDITION.temperatureK, 1e-10),
    check('Native pressure', state.pressurePa, MIXED_SALT_FLOW_CONDITION.pressurePa, 1e-5),
    check('Native density × volume equals complete aqueous species mass', state.densityKgPerM3 * state.volumeM3,
      ledger.stream.solvent.massFlowKgPerS + sum(Object.values(ledger.stream.phases.aqueous.massFlowKgPerS))),
    check('Aqueous species charge equals native charge', ledger.totals.chargeMolarFlowMolPerS, state.values['charge(eq)']),
    check('Species ionic strength', sum(species.map(row => .5 * row.molalityMolPerKgWater * row.charge ** 2)), state.ionicStrengthMolPerKgWater)];
  for (const element of Object.keys(ledger.totals.elementMolarFlowMolPerS)) {
    const aqueous = species.reduce((n, row) => n + row.amountMol * (row.elements[element] ?? 0), 0)
      + state.solventMoles * (element === 'H' ? 2 : element === 'O' ? 1 : 0);
    checks.push(check(`${element} species match native dissolved element`, aqueous,
      element === 'H' ? state.totalHydrogenMol : element === 'O' ? state.totalOxygenMol : state.totalsMol[element] ?? 0));
  }
  for (const row of species) checks.push(check(`${row.id} native species/molality identity`, row.amountMol, row.molalityMolPerKgWater * state.waterKg));
  for (const row of phaseStates) checks.push({ name: row.name + ' pure-solid equilibrium', amountMol: row.amountMol, saturationIndex: row.saturationIndex,
    pass: row.amountMol >= 0 && Number.isFinite(row.saturationIndex) && (row.amountMol > 1e-12 ? Math.abs(row.saturationIndex) <= 1e-9 : row.saturationIndex <= 1e-9) });
  if (!(state.waterKg > 0) || !checks.every(row => row.pass)) fail('MIXED_SALT_NATIVE_STATE', 'Native mixed-salt material state failed physical checks.', checks);
  const split = native.dump.indexOf('EQUILIBRIUM_PHASES_RAW');
  return { id, model: MIXED_SALT_FLOW_MODEL, calculationBasisS: 1, temperatureK: state.temperatureK, pressurePa: state.pressurePa,
    chemistry: ledger.chemistry, phaseStream: { ...ledger.stream, id, properties: { ...ledger.stream.properties, enthalpyFlowW: energy(database.source) } },
    nativeState: { solutionDump: split < 0 ? native.dump : native.dump.slice(0, split), solutionScale: 1 },
    hydrationWaterMolPerS: Object.fromEntries(phaseStates.map(row => {
      const match = row.formula.match(/:(\d*)H2O$/); return [row.name, row.amountMol * (match ? Number(match[1] || 1) : 0)];
    })), native, checks, source: database.source,
    parameterCoverage: { model: 'pitzer', explicitInteractions: database.index.interactions.filter(row => row.species.every(id => present.has(id))),
      scope: 'Unlisted native interactions are defaults, not measured zero. Temperature coefficients are not an experimental validity range.' } };
}

function outputRequest(database, inlets, phases) {
  const water = sum(inlets.map(row => row.phaseStream.solvent.massFlowKgPerS));
  if (!(water > 0)) fail('MIXED_SALT_WATER', 'Native aqueous mixing/equilibrium requires positive liquid solvent.');
  const elements = new Set(inlets.flatMap(row => Object.keys(totalsOf(row).elementMolarFlowMolPerS)).filter(id => !['H', 'O'].includes(id)));
  return { database: 'pitzer.dat', solution: { ...MIXED_SALT_FLOW_CONDITION, waterKg: water, pH: 7, chargeBalance: 'none',
    totalsMolPerKgWater: Object.fromEntries([...elements].map(id => [id, sum(inlets.map(row => totalsOf(row).elementMolarFlowMolPerS[id] ?? 0)) / water])) },
    phases: phases.map(name => ({ name, targetSaturationIndex: 0,
      amountMol: sum(inlets.map(row => row.phaseStream.phases.solid.molarFlowMolPerS[name] ?? 0)) })) };
}

export function compileMixedSaltStep(database, inlets, candidatePhases = []) {
  const phases = [...new Set([...inlets.flatMap(phaseNames), ...candidatePhases])];
  phases.forEach(name => phaseRecord(database, name));
  const request = outputRequest(database, inlets, phases), compiled = compileEquilibrium(request, database.index);
  const selected = compiled.input.slice(compiled.input.indexOf('SELECTED_OUTPUT 1'), compiled.input.indexOf('SAVE solution 1'));
  const input = inlets.map((row, i) => row.nativeState.solutionDump.replace(/^SOLUTION_RAW\s+1\b/m, 'SOLUTION_RAW ' + (i + 1))).join('\n')
    + `\n${selected}MIX 1\n${inlets.map((row, i) => `  ${i + 1} ${row.nativeState.solutionScale}`).join('\n')}\n`
    + (phases.length ? 'EQUILIBRIUM_PHASES 1\n' + request.phases.map(row => `  ${row.name} 0 ${row.amountMol}`).join('\n') + '\n' : '')
    + `USE mix 1\nUSE equilibrium_phases ${phases.length ? '1' : 'none'}\nSAVE solution 1\n`
    + (phases.length ? 'SAVE equilibrium_phases 1\n' : '') + 'END\nDUMP\n  -solution 1\n'
    + (phases.length ? '  -equilibrium_phases 1\n' : '') + 'END\n';
  return { input, phases, request };
}

function graphOrder(project) {
  const units = new Map(project.units.map(row => [row.id, row]));
  if (units.size !== project.units.length || new Set(project.streams.map(row => row.id)).size !== project.streams.length)
    fail('MIXED_SALT_GRAPH', 'Unit and stream ids must be unique.');
  for (const unit of project.units) {
    if (!ports[unit.type]) fail('MIXED_SALT_UNIT', `Unsupported mixed-salt unit: ${unit.type}.`);
    for (const key of Object.keys(unit.spec)) if (!specs[unit.type].includes(key)) fail('MIXED_SALT_SPEC', `${unit.id}: unsupported specification ${key}.`);
    const incoming = project.streams.filter(row => row.target.unitId === unit.id), outgoing = project.streams.filter(row => row.source.unitId === unit.id);
    const inputPorts = incoming.map(row => row.target.port), outputPorts = outgoing.map(row => row.source.port);
    if (unit.type === 'mixer' ? incoming.length < 2 || inputPorts.some(port => !/^in[1-9]\d*$/.test(port))
      : inputPorts.length !== ports[unit.type].in.length || inputPorts.some(port => !ports[unit.type].in.includes(port)))
      fail('MIXED_SALT_PORT', `${unit.id}: connect every required material inlet.`);
    if (new Set(inputPorts).size !== inputPorts.length || new Set(outputPorts).size !== outputPorts.length
      || outputPorts.length !== ports[unit.type].out.length || outputPorts.some(port => !ports[unit.type].out.includes(port)))
      fail('MIXED_SALT_PORT', `${unit.id}: material ports need one actual connection each; use a mechanical filter for phase splitting.`);
  }
  for (const edge of project.streams) if (!units.has(edge.source.unitId) || !units.has(edge.target.unitId)) fail('MIXED_SALT_GRAPH', 'Every connection needs an existing producer and consumer.');
  const order = [], pending = [...project.units];
  while (pending.length) {
    const index = pending.findIndex(unit => project.streams.filter(row => row.target.unitId === unit.id).every(row => order.some(done => done.id === row.source.unitId)));
    if (index < 0) fail('MIXED_SALT_CYCLE', 'This provider supports forward graphs; mixed-salt recycle coupling is not qualified.');
    order.push(pending.splice(index, 1)[0]);
  }
  return order;
}

export function createMixedSaltFlowCalculator(runtime, loadDatabase) {
  let pendingDatabase;
  return async function calculate(project, { verifyStored = true } = {}) {
    if (project.model !== MIXED_SALT_FLOW_MODEL || project.database !== 'pitzer.dat') fail('MIXED_SALT_MODEL', 'Select the explicitly scoped native Pitzer continuous-flow provider.');
    const order = graphOrder(project);
    pendingDatabase ??= loadDatabase(project.database).then(database => ({ ...database, index: indexDatabase(database.text) }));
    const database = await pendingDatabase;
    if (database.index.activityModel !== 'pitzer' || !database.source.sha256) fail('MIXED_SALT_SOURCE', 'A source-tagged native Pitzer database is required.');
    const streams = {}, units = {}, feeds = [], products = [];
    for (const unit of order) {
      const edges = project.streams.filter(row => row.target.unitId === unit.id), inlets = edges.map(row => streams[row.id]), outputs = {};
      let checks = [], nativeInput = null;
      if (unit.type === 'feed') {
        const spec = unit.spec;
        if (spec.temperatureK !== 298.15 || spec.pressurePa !== 101325)
          fail('MIXED_SALT_CONDITION', 'The first mixed-salt provider is qualified only at the source reference point 298.15 K and 101325 Pa; no wider validity interval is inferred.');
        if (!(spec.waterKgPerS > 0) || !Number.isFinite(spec.waterKgPerS)) fail('MIXED_SALT_WATER', 'Specify positive liquid water flow.');
        for (const [id, rate] of Object.entries(spec.elementMolPerS)) {
          if (!core.has(id)) fail('MIXED_SALT_CORE', `${id}: outside the source Pitzer core scope.`);
          if (!Number.isFinite(rate) || rate < 0) fail('MIXED_SALT_RATE', `${id}: supply a finite nonnegative element molar flow.`);
        }
        const phases = Object.entries(spec.solidMolPerS ?? {}).map(([name, amountMol]) => ({ name, targetSaturationIndex: 0, amountMol }));
        phases.forEach(row => phaseRecord(database, row.name));
        const request = { database: project.database, solution: { temperatureK: spec.temperatureK, pressurePa: spec.pressurePa,
          waterKg: spec.waterKgPerS, pH: spec.pH, chargeBalance: 'pH',
          totalsMolPerKgWater: Object.fromEntries(Object.entries(spec.elementMolPerS).map(([id, amount]) => [id, amount / spec.waterKgPerS])) }, phases };
        const compiled = compileEquilibrium(request, database.index); nativeInput = compiled.input;
        const native = runtime.run(database.text, compiled.input), validation = checkPhreeqcRun(request, database.index, { solved: native });
        if (validation.status !== 'PASS') fail('MIXED_SALT_FEED', 'Native feed initialization failed physical checks.', validation.checks);
        outputs.out = readStream(database, native, phases.map(row => row.name), unit.id); checks.push(...validation.checks, ...outputs.out.checks); feeds.push(outputs.out);
      } else if (unit.type === 'mixer' || unit.type === 'equilibrium') {
        const compiled = compileMixedSaltStep(database, inlets, unit.spec.phases ?? []); nativeInput = compiled.input;
        outputs.out = readStream(database, runtime.run(database.text, compiled.input), compiled.phases, unit.id);
        checks.push(...outputs.out.checks, ...balances(inlets, [outputs.out]));
      } else if (unit.type === 'filter') {
        if (![unit.spec.solidCaptureFraction, unit.spec.liquidToCakeFraction].every(value => Number.isFinite(value) && value >= 0 && value <= 1))
          fail('MIXED_SALT_FILTER', 'Mechanical solid-capture and liquid-to-cake fractions must be finite numbers between 0 and 1.');
        const inlet = inlets[0], filter = filterPhaseStream(inlet.chemistry, inlet.phaseStream, unit.spec);
        for (const [port, stream] of Object.entries({ cake: filter.cake, filtrate: filter.filtrate })) {
          const fraction = port === 'cake' ? unit.spec.liquidToCakeFraction : 1 - unit.spec.liquidToCakeFraction;
          const solidFraction = port === 'cake' ? unit.spec.solidCaptureFraction : 1 - unit.spec.solidCaptureFraction;
          outputs[port] = { ...inlet, id: unit.id + ':' + port, phaseStream: { ...stream,
            properties: { ...stream.properties, enthalpyFlowW: energy(database.source),
              aqueousDensityKgPerM3: fraction > 0 ? inlet.phaseStream.properties.aqueousDensityKgPerM3
                : { status: 'UNAVAILABLE', value: null, reason: 'No occupied liquid phase.', source: database.source } } },
            hydrationWaterMolPerS: Object.fromEntries(Object.entries(inlet.hydrationWaterMolPerS).map(([id, value]) => [id, value * solidFraction])),
            parameterCoverage: fraction > 0 ? inlet.parameterCoverage : { model: 'pitzer', explicitInteractions: [],
              scope: 'No occupied liquid phase. Native missing interactions are defaults, not measured zero; no liquid activity is calculated for a dry cake.' },
            nativeState: { ...inlet.nativeState, solutionScale: inlet.nativeState.solutionScale * fraction }, native: null, checks: [] };
        }
        checks.push(...balances(inlets, Object.values(outputs)));
        for (const phase of ['aqueous', 'solid']) for (const [id, rate] of Object.entries(inlet.phaseStream.phases[phase].molarFlowMolPerS))
          checks.push(check(`Filter ${phase} ${id} species flow`, sum(Object.values(outputs).map(row => row.phaseStream.phases[phase].molarFlowMolPerS[id])), rate));
        checks.push(check('Filter free solvent flow', sum(Object.values(outputs).map(row => row.phaseStream.solvent.massFlowKgPerS)), inlet.phaseStream.solvent.massFlowKgPerS));
      } else products.push(inlets[0]);
      if (verifyStored && nativeInput) {
        const native = outputs.out.native, phases = phaseNames(outputs.out);
        const reopen = runtime.run(database.text, `${native.dump}\nDUMP\n  -solution 1\n${phases.length ? '  -equilibrium_phases 1\n' : ''}END\n`);
        const repeated = runtime.run(database.text, nativeInput);
        checks.push({ name: 'Exact native DUMP reopen', pass: native.dump === reopen.dump },
          { name: 'Exact repeated native selected outputs', pass: JSON.stringify(native.outputs) === JSON.stringify(repeated.outputs) });
      }
      if (!checks.every(row => row.pass)) fail('MIXED_SALT_BALANCE', `${unit.id}: closed mixed-salt flow checks failed.`, checks);
      units[unit.id] = { id: unit.id, type: unit.type, inputStreams: edges.map(row => row.id), outputs, checks, nativeInput, energy: energy(database.source) };
      for (const edge of project.streams.filter(row => row.source.unitId === unit.id)) streams[edge.id] = { ...outputs[edge.source.port], id: edge.id };
    }
    const checks = balances(feeds, products);
    if (!checks.every(row => row.pass)) fail('MIXED_SALT_OVERALL', 'Overall mixed-salt feed/product material balance failed.', checks);
    return { model: MIXED_SALT_FLOW_MODEL, status: 'PASS', calculationBasisS: 1, condition: MIXED_SALT_FLOW_CONDITION,
      streams, units, checks, source: database.source, energy: energy(database.source),
      scope: 'Connected native Pitzer material-flow graph at the explicit source reference point. Actual MIX conserves H/O, native species and pure-solid/hydrate equilibrium precede specified mechanical splits. Candidate phases only; no wider experimental validity, global phase stability, gas, energy/duty, adiabatic mixing, kinetics, particle sizing or recycle qualification.' };
  };
}
