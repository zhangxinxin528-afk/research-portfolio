import { indexDatabase, compileEquilibrium } from './phreeqc-model.js';
import { checkPhreeqcRun, readPhreeqcSpecies } from './phreeqc-checks.js';
import { calculatePhreeqcTrain } from './phreeqc-stream.js';

export function createPhreeqcCalculator(runtime, loadDatabase) {
  const databases = new Map();
  return async function calculate(request, { verifyStored = false } = {}) {
    if (!databases.has(request.database)) databases.set(request.database, loadDatabase(request.database).then(value =>
      ({ ...value, index: indexDatabase(value.text) })));
    const database = await databases.get(request.database), compiled = compileEquilibrium(request, database.index);
    const native = { solved: runtime.run(database.text, compiled.input) };
    if (verifyStored) {
      native.reopened = runtime.run(database.text, compiled.reopen(native.solved.dump));
      native.repeated = runtime.run(database.text, compiled.input);
    }
    const validation = checkPhreeqcRun(request, database.index, native);
    const speciesOutput = native.solved.outputs.find(item => item.number === 2);
    const species = speciesOutput ? readPhreeqcSpecies(speciesOutput) : [];
    const present = new Set(species.filter(item => item.amountMol > 0).map(item => item.id));
    const parameterCoverage = { model: database.index.activityModel,
      explicitInteractions: (database.index.interactions ?? []).filter(record => record.species.every(id => present.has(id))),
      scope: 'Only explicit database interaction records are listed. Unlisted Pitzer/SIT interactions follow native defaults; absence is not a measured zero. Temperature coefficients do not establish an experimental validity range.' };
    const result = { kind: 'phreeqc-equilibrium', status: validation.status, ...validation.state,
      species, parameterCoverage,
      atomicWeightsKgPerMol: Object.fromEntries(Object.entries(database.index.masters).filter(([, value]) => value.weight !== null)
        .map(([id, value]) => [id, value.weight / 1000])),
      phases: (request.phases ?? []).map(phase => ({ name: phase.name,
        amountMol: validation.state?.values[phase.name], saturationIndex: validation.state?.values['si_' + phase.name],
        formula: database.index.phases[phase.name].formula, elements: database.index.phases[phase.name].parsedFormula.elements })),
      checks: validation.checks, native, sources: database.source, scope: validation.scope,
      enthalpyJ: null, heatCapacityJPerK: null };
    if (request.basisTimeS !== undefined || request.filter || request.dryer) {
      if (result.status !== 'PASS') return result;
      result.train = calculatePhreeqcTrain(result, request);
      if (result.train.status !== 'PASS') result.status = 'FAIL';
    }
    return result;
  };
}
