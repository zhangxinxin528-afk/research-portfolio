import { compileEquilibrium, indexDatabase } from './phreeqc-model.js';
import { readPhreeqcState, readPhreeqcSpecies, checkPhreeqcRun } from './phreeqc-checks.js';
import { batchEnergyBalance, solveProcessRoot } from './caloric.js';

const check = (name, actual, expected, bound) => ({ name, actual, expected, bound,
  pass: Number.isFinite(actual) && Math.abs(actual - expected) <= bound });

function nativeState(native, request, database, source) {
  const nativeFugacityAtm = native.outputs.find(item => item.number === 3)?.rows.at(-1)?.[0];
  const waterFugacityPa = Number.isFinite(nativeFugacityAtm) ? nativeFugacityAtm * 101325 : null;
  const state = readPhreeqcState(native.outputs.find(item => item.number === 1));
  return { ...state, species: readPhreeqcSpecies(native.outputs.find(item => item.number === 2)),
    phases: (request.phases ?? []).map(phase => ({ name: phase.name, amountMol: state.values[phase.name],
      saturationIndex: state.values['si_' + phase.name], elements: database.phases[phase.name].parsedFormula.elements })),
    waterFugacityPa,
    waterFugacity: { status: waterFugacityPa === null ? 'UNAVAILABLE' : 'CALCULATED', source,
      selectedOutput: 3, nativeExpression: 'SR("H2O(g)")', nativeUnit: 'atm', unit: 'Pa',
      reason: waterFugacityPa === null ? 'Native selected output 3 has no finite water fugacity readback. Water activity alone does not supply absolute fugacity.' : null },
    native };
}

export function compilePhreeqcProcess(request, database, dump, { temperatureK, pressurePa, vaporWaterMol }) {
  if (!(temperatureK > 0) || !(pressurePa > 0) || !(vaporWaterMol >= 0) ||
    ![temperatureK, pressurePa, vaporWaterMol].every(Number.isFinite)) throw new Error('Supply positive temperature/absolute pressure and nonnegative water removal in moles.');
  if (!Object.hasOwn(database.phases, 'H2O(g)') && !database.waterFugacityAvailable) throw new Error('Database has no native H2O(g) fugacity relation.');
  const compiled = compileEquilibrium(request, database);
  const output = compiled.input.slice(compiled.input.indexOf('SELECTED_OUTPUT 1'), compiled.input.indexOf('SAVE solution 1'));
  const phases = (request.phases ?? []).length;
  return `${dump}\n${output}SELECTED_OUTPUT 3
  -reset false
  -high_precision true
USER_PUNCH 3
  -headings Water_fugacity_atm
  -start
  10 PUNCH SR("H2O(g)")
  -end
REACTION 1
  H2O -1
  ${vaporWaterMol} moles
REACTION_TEMPERATURE 1
  ${temperatureK - 273.15}
REACTION_PRESSURE 1
  ${pressurePa / 101325}
USE solution 1
${phases ? 'USE equilibrium_phases 1\n' : ''}SAVE solution 1
${phases ? 'SAVE equilibrium_phases 1\n' : ''}END
DUMP
  -solution 1
${phases ? '  -equilibrium_phases 1\n' : ''}END
`;
}

export function checkPhreeqcProcess(inlet, outlet, specification, request, database) {
  const elements = new Set(['H', 'O', ...Object.keys(request.solution.totalsMolPerKgWater).map(id => id.split('(')[0]),
    ...inlet.phases.flatMap(phase => Object.keys(phase.elements))]);
  const total = (state, element) => (element === 'H' ? state.totalHydrogenMol : element === 'O' ? state.totalOxygenMol : state.totalsMol[element] ?? 0)
    + state.phases.reduce((sum, phase) => sum + phase.amountMol * (phase.elements[element] ?? 0), 0);
  const checks = [check('Process temperature', outlet.temperatureK, specification.temperatureK, 1e-10),
    check('Process pressure', outlet.pressurePa, specification.pressurePa, 1e-10 * specification.pressurePa)];
  for (const element of elements) {
    const vapor = specification.vaporWaterMol * (element === 'H' ? 2 : element === 'O' ? 1 : 0);
    checks.push(check(`${element} total including vapor and hydrated solids`, total(outlet, element) + vapor,
      total(inlet, element), 1e-9 * Math.max(1, Math.abs(total(inlet, element)))));
  }
  checks.push(check('Closed batch charge', outlet.values['charge(eq)'], inlet.values['charge(eq)'], 1e-9));
  const aqueousMass = [...elements].reduce((sum, element) => sum +
    (total(outlet, element) - outlet.phases.reduce((solid, phase) => solid + phase.amountMol * (phase.elements[element] ?? 0), 0)) * database.masters[element].weight / 1000, 0);
  checks.push(check('Native solution density × volume', outlet.densityKgPerM3 * outlet.volumeM3, aqueousMass, 1e-9 * Math.max(1, aqueousMass)));
  const ionicStrength = outlet.species.reduce((sum, species) => sum + .5 * species.molalityMolPerKgWater * species.charge ** 2, 0);
  checks.push(check('Process species ionic strength', ionicStrength, outlet.ionicStrengthMolPerKgWater, 1e-9 * Math.max(1, ionicStrength)));
  for (const element of elements) {
    const water = outlet.solventMoles * (element === 'H' ? 2 : element === 'O' ? 1 : 0);
    const speciesTotal = water + outlet.species.reduce((sum, species) => sum + species.amountMol * (species.elements[element] ?? 0), 0);
    const dissolved = element === 'H' ? outlet.totalHydrogenMol : element === 'O' ? outlet.totalOxygenMol : outlet.totalsMol[element] ?? 0;
    checks.push(check(`${element} process aqueous species`, speciesTotal, dissolved, 1e-9 * Math.max(1, dissolved)));
  }
  for (const phase of outlet.phases) {
    const target = request.phases.find(item => item.name === phase.name).targetSaturationIndex;
    checks.push({ name: `${phase.name} phase equilibrium`, amountMol: phase.amountMol, saturationIndex: phase.saturationIndex,
      pass: phase.amountMol >= 0 && (phase.amountMol > 1e-12 ? Math.abs(phase.saturationIndex - target) <= 1e-9 : phase.saturationIndex <= target + 1e-9) });
  }
  return checks;
}

export function createPhreeqcProcessCalculator(runtime, loadDatabase, { enthalpy, vaporFugacity } = {}) {
  const databases = new Map();
  return async function calculate(request, specification, { verifyStored = false } = {}) {
    if (!databases.has(request.database)) databases.set(request.database, loadDatabase(request.database).then(value => ({ ...value,
      index: { ...indexDatabase(value.text), waterFugacityAvailable: /^H2O\(g\)\s*$/m.test(value.text) } })));
    const database = await databases.get(request.database), compiled = compileEquilibrium(request, database.index);
    const initial = runtime.run(database.text, compiled.input);
    const initialChecks = checkPhreeqcRun(request, database.index, { solved: initial });
    if (initialChecks.status !== 'PASS') throw new Error('Inlet equilibrium failed physical checks.');
    const inlet = nativeState(initial, request, database.index, database.source);
    if (specification.kind === 'crystallizer' && specification.vaporWaterMol !== 0) throw new Error('Cooling crystallizer requires zero vapor water removal.');
    if (!['crystallizer', 'evaporator', 'equilibrium-dryer'].includes(specification.kind)) throw new Error('Choose crystallizer, evaporator or equilibrium-dryer.');
    if (specification.nonvolatileSolutes !== true) throw new Error('This water-only process requires an explicit nonvolatile-solute scope. Volatile solutes need a multicomponent vapor model.');
    if (specification.basisTimeS !== undefined && (!(specification.basisTimeS > 0) || !Number.isFinite(specification.basisTimeS))) throw new Error('Batch-to-flow basis time must be finite and positive.');
    if (specification.solveFor !== undefined && !['specified-temperature', 'temperature-at-duty', 'boiling-temperature'].includes(specification.solveFor)) throw new Error('Choose a supported process specification.');
    const evaluate = async temperatureK => {
      const spec = { ...specification, temperatureK }, input = compilePhreeqcProcess(request, database.index, initial.dump, spec);
      const native = runtime.run(database.text, input), outlet = nativeState(native, request, database.index, database.source);
      if (!(outlet.waterKg > 0)) throw new Error('Aqueous solvent is depleted; the native aqueous model does not describe a fully dry solid.');
      const checks = checkPhreeqcProcess(inlet, outlet, spec, request, database.index);
      if (!checks.every(item => item.pass)) throw Object.assign(new Error('Process equilibrium failed physical checks.'), { checks });
      const energy = await batchEnergyBalance(enthalpy, inlet, outlet, spec.vaporWaterMol, spec.basisTimeS);
      return { input, outlet, energy, checks, spec };
    };
    let solved;
    if (specification.solveFor === 'temperature-at-duty') {
      if (!enthalpy || !Number.isFinite(specification.dutyJ)) throw new Error('Specified-duty temperature calculation requires a complete enthalpy model and finite duty.');
      solved = await solveProcessRoot(async temperatureK => { const value = await evaluate(temperatureK);
        return { ...value, residual: value.energy.dutyJ - specification.dutyJ }; }, specification.temperatureBracketK, specification.energyToleranceJ);
      solved.checks.push(check('Specified process duty', solved.energy.dutyJ, specification.dutyJ, specification.energyToleranceJ));
    } else if (specification.solveFor === 'boiling-temperature') {
      if (!vaporFugacity) throw new Error('Boiling temperature requires a source-tagged vapor water fugacity model at the specified pressure.');
      solved = await solveProcessRoot(async temperatureK => { const value = await evaluate(temperatureK);
        const vapor = await vaporFugacity({ temperatureK, pressurePa: specification.pressurePa });
        if (!(vapor.fugacityPa > 0) || !vapor.source || vapor.withinRange !== true) throw new Error('Vapor fugacity requires a positive value, source and affirmative validity-range check.');
        return { ...value, vapor, residual: value.outlet.waterFugacityPa - vapor.fugacityPa }; }, specification.temperatureBracketK, specification.fugacityTolerancePa);
      solved.checks.push(check('Liquid/vapor water fugacity', solved.outlet.waterFugacityPa, solved.vapor.fugacityPa, specification.fugacityTolerancePa));
    } else solved = await evaluate(specification.temperatureK);
    if (verifyStored) {
      solved.reopened = runtime.run(database.text, compiled.reopen(solved.outlet.native.dump));
      solved.repeated = runtime.run(database.text, solved.input);
      solved.checks.push({ name: 'Process stored native state', pass: solved.outlet.native.dump === solved.reopened.dump },
        { name: 'Process repeated native calculation', pass: JSON.stringify(solved.outlet.native.outputs) === JSON.stringify(solved.repeated.outputs) });
    }
    return { kind: 'phreeqc-process', status: solved.checks.every(item => item.pass) ? 'PASS' : 'FAIL', inlet, ...solved,
      vapor: { species: 'H2O', amountMol: solved.spec.vaporWaterMol, temperatureK: solved.spec.temperatureK, pressurePa: solved.spec.pressurePa },
      sources: database.source, scope: 'Closed nonvolatile-solute batch with actual native aqueous/mineral equilibrium after water removal; hydrate water included. Caloric and vapor fugacity qualification belong to their explicit providers. No particle sizing, drying rate, residence-time, fully dry product or omitted volatile species prediction.' };
  };
}
