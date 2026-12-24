import { daviesLogGamma } from '../../electrolyte-model.js';
// AURA dilute aqueous equilibrium. Activities use mol/kg water / 1 mol/kg.
const LN10 = Math.log(10);
const R = 8.31446261815324;
const dot = (terms, value) => Object.entries(terms).reduce((sum, [id, n]) => sum + n * value(id), 0);
const norm = values => Math.max(...values.map(Math.abs));

export function logKAt(reaction, temperatureK) {
  const { log10K, referenceTemperatureK, deltaHJPerMol, temperatureRangeK } = reaction;
  if (!Number.isFinite(log10K) || !Number.isFinite(referenceTemperatureK) || !reaction.source) throw new Error(`${reaction.id}: specify log10K, reference temperature and source.`);
  if (temperatureRangeK && (temperatureK < temperatureRangeK[0] || temperatureK > temperatureRangeK[1])) throw new Error(`${reaction.id}: temperature outside supplied data range.`);
  if (temperatureK === referenceTemperatureK) return log10K;
  if (!temperatureRangeK || !Number.isFinite(deltaHJPerMol)) throw new Error(`${reaction.id}: temperature dependence and its range are unavailable.`);
  return log10K - deltaHJPerMol / (R * LN10) * (1 / temperatureK - 1 / referenceTemperatureK);
}

function linearSolve(matrix, rhs) {
  const a = matrix.map((row, i) => [...row, rhs[i]]);
  for (let k = 0; k < a.length; k++) {
    let pivot = k;
    for (let i = k + 1; i < a.length; i++) if (Math.abs(a[i][k]) > Math.abs(a[pivot][k])) pivot = i;
    [a[k], a[pivot]] = [a[pivot], a[k]];
    if (Math.abs(a[k][k]) < 1e-14) throw new Error('Dependent equilibrium or balance equations.');
    for (let i = k + 1; i < a.length; i++) {
      const factor = a[i][k] / a[k][k];
      for (let j = k; j <= a.length; j++) a[i][j] -= factor * a[k][j];
    }
  }
  const x = Array(a.length).fill(0);
  for (let i = a.length - 1; i >= 0; i--) x[i] = (a[i][a.length] - a[i].slice(i + 1, a.length).reduce((sum, n, j) => sum + n * x[i + 1 + j], 0)) / a[i][i];
  return x;
}

function newton(evaluate, initial, tolerance, maxIterations) {
  let x = initial;
  for (let iteration = 0; iteration <= maxIterations; iteration++) {
    const state = evaluate(x);
    if (norm(state.residuals) <= tolerance) return { ...state, iterations: iteration };
    if (iteration === maxIterations) break;
    const columns = x.map((value, k) => {
      const shifted = [...x]; shifted[k] = value + 1e-5;
      return evaluate(shifted).residuals.map((n, i) => (n - state.residuals[i]) / 1e-5);
    });
    const step = linearSolve(state.residuals.map((_, i) => columns.map(col => col[i])), state.residuals.map(n => -n));
    let fraction = Math.min(1, 6 / norm(step));
    let next;
    while (fraction >= 1 / 65536) {
      next = x.map((value, i) => value + fraction * step[i]);
      if (norm(evaluate(next).residuals) < norm(state.residuals)) break;
      fraction /= 2;
    }
    if (fraction < 1 / 65536) throw new Error('Aqueous Newton line search did not reduce the residual.');
    x = next;
  }
  throw new Error('Aqueous equilibrium did not converge.');
}

function compile(model) {
  const { species, reactions, balances, activityModel, temperatureK, pressurePa, chargeEquation } = model;
  const byId = new Map(species.map(s => [s.id, s]));
  if (byId.size !== species.length) throw new Error('Species IDs must be unique.');
  if (!['ideal', 'davies'].includes(activityModel) || !['enforced', 'checked'].includes(chargeEquation)) throw new Error('Specify ideal/Davies activities and enforced/checked charge balance.');
  if (!(temperatureK > 0) || pressurePa !== 101325) throw new Error('This model requires positive temperature and 101325 Pa; pressure dependence is unavailable.');
  if (activityModel === 'davies' && temperatureK !== 298.15) throw new Error('Existing AURA Davies constants support 298.15 K only.');
  for (const s of species) if (!['aqueous', 'solvent', 'solid'].includes(s.phase) || !Number.isFinite(s.charge) || !s.elements) throw new Error(`${s.id}: specify phase, charge and element counts.`);
  const aq = species.filter(s => s.phase === 'aqueous');
  const solids = species.filter(s => s.phase === 'solid');
  if (solids.length > 4) throw new Error('This active-set model supports at most four candidate pure solids.');
  const aqueousReactions = reactions.filter(r => !r.solid);
  const solidReactions = solids.map(s => {
    const matches = reactions.filter(r => r.solid === s.id);
    if (matches.length !== 1 || matches[0].stoichiometry[s.id] !== -1) throw new Error(`${s.id}: specify one dissolution reaction with solid coefficient -1.`);
    return matches[0];
  });
  if (aqueousReactions.length + balances.length + Number(chargeEquation === 'enforced') !== aq.length) throw new Error('Aqueous reactions, independent balances and charge equation must match the aqueous unknown count.');
  for (const r of reactions) {
    for (const id of Object.keys(r.stoichiometry)) if (!byId.has(id)) throw new Error(`${r.id}: unknown species ${id}.`);
    if (dot(r.stoichiometry, id => byId.get(id).charge) !== 0) throw new Error(`${r.id}: reaction charge is not balanced.`);
    const elements = new Set(Object.keys(r.stoichiometry).flatMap(id => Object.keys(byId.get(id).elements)));
    for (const e of elements) if (Math.abs(dot(r.stoichiometry, id => byId.get(id).elements[e] ?? 0)) > 1e-10) throw new Error(`${r.id}: ${e} is not balanced.`);
    logKAt(r, temperatureK);
    for (const b of balances) if (Math.abs(dot(r.stoichiometry, id => b.coefficients[id] ?? 0)) > 1e-10) throw new Error(`${b.id}: analytical balance is not conserved by ${r.id}.`);
  }
  for (const b of balances) if (!(b.totalMolPerKgWater > 0)) throw new Error(`${b.id}: analytical total must be positive.`);
  return { byId, aq, solids, aqueousReactions, solidReactions };
}

export function solveAqueous(model) {
  const { byId, aq, solids, aqueousReactions, solidReactions } = compile(model);
  const tolerance = model.tolerance ?? 1e-10;
  const scale = Math.max(...model.balances.map(b => b.totalMolPerKgWater), 1e-7);
  const trials = [];
  for (let mask = 0; mask < 2 ** solids.length; mask++) {
    const active = solids.filter((_, i) => mask & (1 << i));
    const unknowns = [...aq, ...active];
    const evaluate = x => {
      const amounts = Object.fromEntries(unknowns.map((s, i) => [s.id, Math.exp(x[i])]));
      const molality = id => amounts[id] ?? 0;
      const ionicStrength = aq.reduce((sum, s) => sum + .5 * molality(s.id) * s.charge ** 2, 0);
      const logGamma = s => model.activityModel === 'davies' ? daviesLogGamma(s.charge, ionicStrength) : 0;
      const logActivity = id => byId.get(id).phase === 'aqueous' ? Math.log10(molality(id)) + logGamma(byId.get(id)) : 0;
      const reactionResidual = r => dot(r.stoichiometry, logActivity) - logKAt(r, model.temperatureK);
      const balanceResidual = b => (dot(b.coefficients, molality) - b.totalMolPerKgWater) / b.totalMolPerKgWater;
      const charge = aq.reduce((sum, s) => sum + s.charge * molality(s.id), 0);
      const residuals = [...aqueousReactions.map(reactionResidual), ...model.balances.map(balanceResidual)];
      if (model.chargeEquation === 'enforced') residuals.push(charge / scale);
      residuals.push(...solidReactions.filter(r => active.some(s => s.id === r.solid)).map(reactionResidual));
      return { amounts, ionicStrength, charge, residuals, logActivity, logGamma,
        saturation: solidReactions.map(r => ({ id: r.solid, saturationIndex: reactionResidual(r), amountMolPerKgWater: molality(r.solid) })) };
    };
    try {
      const state = newton(evaluate, unknowns.map(s => Math.log(s.initialMolality ?? scale / unknowns.length)), tolerance, model.maxIterations ?? 100);
      const unstable = state.saturation.filter(s => !active.some(a => a.id === s.id) && s.saturationIndex > tolerance);
      trials.push({ activeSolids: active.map(s => s.id), status: unstable.length ? 'SUPERSATURATED_INACTIVE_SOLID' : 'CONVERGED', iterations: state.iterations, maxResidual: norm(state.residuals) });
      if (unstable.length) continue;
      if (Math.abs(state.charge) / scale > tolerance) throw new Error('Solved composition is not electrically neutral.');
      if (model.activityModel === 'davies' && state.ionicStrength > .1 + 1e-12) throw new Error('Existing AURA Davies scope: ionic strength ≤0.1 mol/kg water.');
      const distribution = aq.map(s => ({ id: s.id, charge: s.charge, molalityMolPerKgWater: state.amounts[s.id], gamma: 10 ** state.logGamma(s), activity: 10 ** state.logActivity(s.id) }));
      return { status: 'CONVERGED', temperatureK: model.temperatureK, pressurePa: model.pressurePa, activityModel: model.activityModel,
        distribution, solids: state.saturation, ionicStrengthMolPerKgWater: state.ionicStrength, chargeMolPerKgWater: state.charge,
        balances: model.balances.map(b => ({ id: b.id, targetMolPerKgWater: b.totalMolPerKgWater, calculatedMolPerKgWater: dot(b.coefficients, id => state.amounts[id] ?? 0) })),
        reactions: model.reactions.map(r => ({ id: r.id, log10K: logKAt(r, model.temperatureK), source: r.source })),
        pH: model.protonSpecies ? -state.logActivity(model.protonSpecies) : null,
        iterations: state.iterations, maxResidual: norm(state.residuals), trials,
        caloric: { status: 'UNAVAILABLE', reason: 'Species formation enthalpies, heat capacities and excess solution enthalpy are not supplied by the activity model.' },
        density: { status: 'UNAVAILABLE', reason: 'Aqueous partial molar volumes are not supplied by the activity model.' },
        scope: 'Specified species and candidate pure solids only; dilute fixed-water activity 1, neutral-species gamma 1, isothermal and 1 atm. No omitted-species, gas/VLE, solid-solution, nucleation, kinetic, solvent-depletion or global stability qualification.' };
    } catch (error) {
      trials.push({ activeSolids: active.map(s => s.id), status: 'FAILED', reason: error.message });
    }
  }
  throw Object.assign(new Error('No admissible aqueous/solid active set converged.'), { trials });
}
