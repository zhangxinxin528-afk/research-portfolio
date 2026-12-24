import { validateReaction } from './reaction.js';
import { validateEquilibriumReaction } from './equilibrium.js';
import { compileRateExpression, emitNativeRateExpression, RateExpressionError } from './rate-expression.js';

export const KINETIC_BASIS = Object.freeze({ phase: 'vapor', basis: 'molar-concentration',
  concentrationUnit: 'mol/m3', rateUnit: 'mol/[m3.s]', activationEnergyUnit: 'J/mol' });
export const PFR_SOLVERS = Object.freeze({ default: 0, bdf: 3, 'aura-rk45': 4 });
export const KINETIC_PHASES = Object.freeze(['vapor', 'liquid']);

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const identifier = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value);
const issue = (path, code, message) => ({ path, code, message });
const fields = (value, allowed) => Object.keys(value).filter(key => !allowed.includes(key))
  .map(key => issue(key, 'KINETIC_FIELD', `Unsupported field: ${key}.`));

export function validateKineticReaction(reaction, compounds) {
  if (!object(reaction)) return [issue('', 'KINETIC_REACTION', 'Enter a kinetic reaction.')];
  const catalyst = reaction.type === 'catalytic-expression';
  const expression = reaction.type === 'kinetic-expression' || catalyst;
  const issues = fields(reaction, ['id', 'name', 'type', 'baseCompound', 'stoichiometry', 'phase', 'basis', 'temperatureRangeK',
    ...(expression ? ['rateExpression'] : ['forward', 'reverse']), ...(catalyst ? ['dataSource'] : [])]);
  if (!identifier(reaction.id)) issues.push(issue('id', 'KINETIC_ID', 'Enter a reaction ID using letters, numbers, underscores or hyphens.'));
  if (typeof reaction.name !== 'string' || !reaction.name.trim()) issues.push(issue('name', 'KINETIC_NAME', 'Enter a reaction name.'));
  if (!['kinetic', 'kinetic-expression', 'catalytic-expression'].includes(reaction.type)) issues.push(issue('type', 'KINETIC_TYPE', 'Select power-law or structured rate-expression kinetics.'));
  issues.push(...validateReaction({ baseCompound: reaction.baseCompound, stoichiometry: reaction.stoichiometry }, compounds));
  if (!KINETIC_PHASES.includes(reaction.phase)) issues.push(issue('phase', 'KINETIC_PHASE', 'Select vapor or liquid kinetics.'));
  if (reaction.basis !== KINETIC_BASIS.basis) issues.push(issue('basis', 'KINETIC_BASIS', 'Use molar concentration in mol/m3 and base-reactant consumption rate in mol/[m3.s].'));
  if (expression) {
    try {
      compileRateExpression(reaction.rateExpression);
      if ((reaction.rateExpression.normalization === 'catalyst-mass') !== catalyst)
        issues.push(issue('rateExpression.normalization', 'RATE_BASIS', 'Catalytic expressions require catalyst-mass normalization; homogeneous expressions use volume rates.'));
      if (catalyst && (typeof reaction.dataSource !== 'string' || !reaction.dataSource.trim()))
        issues.push(issue('dataSource', 'CATALYST_DATA_SOURCE', 'Declare the kinetic-data source.'));
      for (const declaration of Object.values(reaction.rateExpression.concentrations))
        if (!object(reaction.stoichiometry) || !Object.hasOwn(reaction.stoichiometry, declaration.compoundId))
          issues.push(issue('rateExpression.concentrations', 'RATE_PARTICIPANT', 'Include each declared concentration compound in stoichiometry; use zero for an unchanged participant.'));
      if (reaction.rateExpression.phase !== reaction.phase || JSON.stringify(reaction.rateExpression.temperatureRangeK) !== JSON.stringify(reaction.temperatureRangeK))
        issues.push(issue('rateExpression', 'RATE_CONFLICT', 'Expression phase and temperature range must match the reaction.'));
    } catch (error) {
      if (!(error instanceof RateExpressionError)) throw error;
      issues.push(issue(`rateExpression${error.path ? '.' + error.path : ''}`, error.code, error.message));
    }
  }
  for (const direction of expression ? [] : ['forward', 'reverse']) {
    const law = reaction[direction];
    if (direction === 'reverse' && law === undefined) continue;
    if (!object(law)) { issues.push(issue(direction, 'KINETIC_LAW', 'Enter Arrhenius coefficients and reaction orders.')); continue; }
    issues.push(...fields(law, ['preExponentialFactor', 'activationEnergyJPerMol', 'orders']).map(item => ({ ...item, path: `${direction}.${item.path}` })));
    if (!finite(law.preExponentialFactor) || law.preExponentialFactor < 0)
      issues.push(issue(`${direction}.preExponentialFactor`, 'KINETIC_A', 'The Arrhenius pre-exponential factor must be finite and nonnegative. Its units depend on the total reaction order.'));
    if (!finite(law.activationEnergyJPerMol)) issues.push(issue(`${direction}.activationEnergyJPerMol`, 'KINETIC_E', 'Enter a finite activation energy in J/mol.'));
    if (!object(law.orders)) { issues.push(issue(`${direction}.orders`, 'KINETIC_ORDERS', 'Enter reaction orders keyed by compound ID.')); continue; }
    for (const [compound, order] of Object.entries(law.orders)) {
      if (!object(reaction.stoichiometry) || !Object.hasOwn(reaction.stoichiometry, compound))
        issues.push(issue(`${direction}.orders.${compound}`, 'KINETIC_ORDER_COMPOUND', 'Include this compound in the stoichiometry; use zero for an unchanged participant.'));
      if (!finite(order) || order < 0) issues.push(issue(`${direction}.orders.${compound}`, 'KINETIC_ORDER', 'This version supports finite nonnegative reaction orders.'));
    }
  }
  const range = reaction.temperatureRangeK;
  if (!Array.isArray(range) || range.length !== 2 || !range.every(finite) || !(range[0] > 0 && range[1] > range[0]))
    issues.push(issue('temperatureRangeK', 'KINETIC_TEMPERATURE', 'Enter a positive, increasing temperature range [minimum K, maximum K] for the kinetic data.'));
  return issues;
}

export function validateReactionSet(set, reactions) {
  if (!object(set)) return [issue('', 'REACTION_SET', 'Enter a reaction set.')];
  const issues = fields(set, ['id', 'name', 'reactionIds']);
  if (!identifier(set.id)) issues.push(issue('id', 'REACTION_SET_ID', 'Enter a reaction set ID.'));
  if (typeof set.name !== 'string' || !set.name.trim()) issues.push(issue('name', 'REACTION_SET_NAME', 'Enter a reaction set name.'));
  if (!Array.isArray(set.reactionIds) || !set.reactionIds.length) return [...issues, issue('reactionIds', 'REACTION_SET_EMPTY', 'Select at least one reaction.')];
  if (new Set(set.reactionIds).size !== set.reactionIds.length) issues.push(issue('reactionIds', 'REACTION_SET_DUPLICATE', 'Select each reaction once.'));
  for (const id of set.reactionIds) if (!reactions.some(reaction => reaction.id === id))
    issues.push(issue('reactionIds', 'REACTION_SET_REFERENCE', `Reaction ${id} is not defined.`));
  return issues;
}

export function validateKineticReactions(project) {
  const issues = [], reactions = project.reactions ?? [], sets = project.reactionSets ?? [];
  if (!Array.isArray(reactions) || !Array.isArray(sets)) return [issue('reactions', 'KINETIC_COLLECTION', 'Reactions and reaction sets must be arrays.')];
  const add = (prefix, problems) => issues.push(...problems.map(item => ({ ...item, path: `${prefix}${item.path ? `.${item.path}` : ''}` })));
  reactions.forEach((reaction, index) => add(`reactions.${index}`, (reaction?.type === 'equilibrium' ? validateEquilibriumReaction : validateKineticReaction)(reaction, project.compounds)));
  sets.forEach((set, index) => add(`reactionSets.${index}`, validateReactionSet(set, reactions.filter(object))));
  for (const [field, values] of [['reactions', reactions], ['reactionSets', sets]]) {
    const ids = values.filter(object).map(value => value.id);
    if (new Set(ids).size !== ids.length) issues.push(issue(field, 'KINETIC_DUPLICATE_ID', 'Each ID must be unique within its collection.'));
  }
  return issues;
}

export const validateReactions = validateKineticReactions;

export function validatePfrSpec(spec, project) {
  if (!object(spec)) return [issue('', 'PFR_SPEC', 'Enter a plug-flow reactor specification.')];
  const catalyst = selectedReactions(spec, project).some(reaction => reaction.type === 'catalytic-expression');
  const issues = fields(spec, ['reactionSetId', 'mode', 'volumeM3', 'pressureDropPa', 'volumeStepFraction', 'solver', 'outletTemperatureK', 'odeAbsoluteTolerance', 'odeRelativeTolerance', ...(catalyst ? ['catalystMassKg', 'catalystVoidFraction', 'catalystDataSource'] : [])]);
  if (catalyst) issues.push(...validateCatalystSpec(spec, project, true));
  if (reactionTypes(spec, project).some(type => !['kinetic', 'kinetic-expression', 'catalytic-expression'].includes(type))) issues.push(issue('reactionSetId', 'PFR_REACTION_TYPE', 'Use kinetic reactions only in a plug-flow reactor.'));
  if (new Set(reactionPhases(spec, project)).size > 1) issues.push(issue('reactionSetId', 'PFR_PHASE', 'Use one homogeneous vapor or liquid reaction phase per plug-flow reactor.'));
  if (!Array.isArray(project.reactionSets) || !project.reactionSets.some(set => object(set) && set.id === spec.reactionSetId)) issues.push(issue('reactionSetId', 'PFR_REACTION_SET', 'Select a defined reaction set.'));
  if (!['isothermal', 'adiabatic', 'outlet-temperature'].includes(spec.mode)) issues.push(issue('mode', 'PFR_MODE', 'Select isothermal, adiabatic or an imposed outlet temperature.'));
  if (!finite(spec.volumeM3) || spec.volumeM3 <= 0) issues.push(issue('volumeM3', 'PFR_VOLUME', 'Enter a positive reactor volume in m3.'));
  if (!finite(spec.pressureDropPa) || spec.pressureDropPa < 0) issues.push(issue('pressureDropPa', 'PFR_PRESSURE_DROP', 'Enter a nonnegative total pressure drop in Pa.'));
  if (!finite(spec.volumeStepFraction) || !(spec.volumeStepFraction > 0 && spec.volumeStepFraction <= 1)) issues.push(issue('volumeStepFraction', 'PFR_STEP', 'Enter an axial volume fraction greater than zero and no greater than one.'));
  if (!Object.hasOwn(PFR_SOLVERS, spec.solver)) issues.push(issue('solver', 'PFR_SOLVER', 'Select native default, BDF or AURA RK45. AURA RK45 is for non-stiff equations.'));
  for (const key of ['odeAbsoluteTolerance', 'odeRelativeTolerance'])
    if (spec[key] !== undefined && (!finite(spec[key]) || spec[key] <= 0)) issues.push(issue(key, 'PFR_TOLERANCE', 'ODE tolerances must be positive and finite.'));
  if (spec.mode === 'outlet-temperature') {
    if (!finite(spec.outletTemperatureK) || spec.outletTemperatureK <= 0) issues.push(issue('outletTemperatureK', 'PFR_TEMPERATURE', 'Enter a positive outlet temperature in K.'));
  } else if (Object.hasOwn(spec, 'outletTemperatureK')) issues.push(issue('outletTemperatureK', 'PFR_TEMPERATURE_MODE', 'Isothermal operation uses the inlet temperature; set an outlet temperature only in outlet-temperature mode.'));
  return issues;
}

export function validateCstrSpec(spec, project) {
  if (!object(spec)) return [issue('', 'CSTR_SPEC', 'Enter a stirred-tank reactor specification.')];
  const catalyst = selectedReactions(spec, project).some(reaction => reaction.type === 'catalytic-expression');
  const issues = fields(spec, ['reactionSetId', 'mode', 'volumeM3', 'pressureDropPa', 'steadyStateTolerance', 'maximumIterations', 'initialTimeSteps', ...(catalyst ? ['catalystMassKg', 'catalystDataSource'] : [])]);
  if (catalyst) issues.push(...validateCatalystSpec(spec, project, false));
  if (reactionTypes(spec, project).some(type => !['kinetic', 'kinetic-expression', 'catalytic-expression'].includes(type))) issues.push(issue('reactionSetId', 'CSTR_REACTION_TYPE', 'Use kinetic reactions only in a stirred-tank reactor.'));
  if (!Array.isArray(project.reactionSets) || !project.reactionSets.some(set => object(set) && set.id === spec.reactionSetId))
    issues.push(issue('reactionSetId', 'CSTR_REACTION_SET', 'Select a defined reaction set.'));
  if (!['isothermal', 'adiabatic'].includes(spec.mode)) issues.push(issue('mode', 'CSTR_MODE', 'Select isothermal operation at inlet temperature or adiabatic operation.'));
  if (new Set(reactionPhases(spec, project)).size > 1) issues.push(issue('reactionSetId', 'CSTR_PHASE', 'Use one reaction phase per stirred-tank reactor. Multiphase kinetics is not supported.'));
  if (!finite(spec.volumeM3) || spec.volumeM3 <= 0) issues.push(issue('volumeM3', 'CSTR_VOLUME', 'Enter a positive reactor volume in m3.'));
  if (!finite(spec.pressureDropPa) || spec.pressureDropPa < 0) issues.push(issue('pressureDropPa', 'CSTR_PRESSURE_DROP', 'Enter a nonnegative total pressure drop in Pa.'));
  if (spec.steadyStateTolerance !== undefined && (!finite(spec.steadyStateTolerance) || spec.steadyStateTolerance <= 0))
    issues.push(issue('steadyStateTolerance', 'CSTR_NUMERICS', 'Enter a positive finite steady component-balance tolerance.'));
  for (const key of ['maximumIterations', 'initialTimeSteps']) if (spec[key] !== undefined && (!Number.isInteger(spec[key]) || spec[key] < 1 || spec[key] > 2147483647))
    issues.push(issue(key, 'CSTR_NUMERICS', 'Enter a positive 32-bit integer.'));
  return issues;
}

export function reactionPhases(spec, project) {
  return selectedReactions(spec, project).map(reaction => reaction.phase);
}

function reactionTypes(spec, project) {
  return selectedReactions(spec, project).map(reaction => reaction.type);
}

function selectedReactions(spec, project) {
  const set = Array.isArray(project.reactionSets) ? project.reactionSets.find(set => object(set) && set.id === spec.reactionSetId) : undefined;
  const ids = Array.isArray(set?.reactionIds) ? set.reactionIds : [];
  return (Array.isArray(project.reactions) ? project.reactions : []).filter(reaction => object(reaction) && ids.includes(reaction.id));
}

// Called only after validation. Native formulas are emitted from validated JSON nodes.
export function nativeKineticParameters(reaction) {
  if (['kinetic-expression', 'catalytic-expression'].includes(reaction.type)) {
    const { numeratorExpression, denominatorExpression } = emitNativeRateExpression(reaction.rateExpression, reaction.stoichiometry);
    return { nativeRateExpression: { numeratorExpression, denominatorExpression } };
  }
  const orders = law => Object.fromEntries(Object.keys(reaction.stoichiometry).map(compound => [compound, law?.orders[compound] ?? 0]));
  return { name: reaction.id, description: reaction.name, stoichiometry: structuredClone(reaction.stoichiometry),
    directOrders: orders(reaction.forward), reverseOrders: orders(reaction.reverse), baseCompound: reaction.baseCompound,
    phase: reaction.phase, basis: 'molar concentration', amountUnits: KINETIC_BASIS.concentrationUnit, rateUnits: KINETIC_BASIS.rateUnit,
    aForward: reaction.forward.preExponentialFactor, eForward: reaction.forward.activationEnergyJPerMol,
    aReverse: reaction.reverse?.preExponentialFactor ?? 0, eReverse: reaction.reverse?.activationEnergyJPerMol ?? 0,
    activationEnergyUnit: KINETIC_BASIS.activationEnergyUnit, minimumTemperatureK: reaction.temperatureRangeK[0], maximumTemperatureK: reaction.temperatureRangeK[1] };
}

function validateCatalystSpec(spec, project, pfr) {
  const issues = [];
  if (selectedReactions(spec, project).some(reaction => reaction.type !== 'catalytic-expression'))
    issues.push(issue('reactionSetId', 'CATALYST_MIXED_BASIS', 'Use a catalyst-mass reaction set with one declared bulk phase. Mixed volume and catalyst-mass rate sets require a separate holdup model.'));
  if (!finite(spec.catalystMassKg) || spec.catalystMassKg <= 0) issues.push(issue('catalystMassKg', 'CATALYST_MASS', 'Enter the real positive catalyst mass in kg.'));
  if (pfr && (!finite(spec.catalystVoidFraction) || spec.catalystVoidFraction <= 0 || spec.catalystVoidFraction >= 1))
    issues.push(issue('catalystVoidFraction', 'CATALYST_VOID', 'Enter a catalyst-bed void fraction strictly between zero and one. Reactor volume is total bed volume.'));
  if (typeof spec.catalystDataSource !== 'string' || !spec.catalystDataSource.trim()) issues.push(issue('catalystDataSource', 'CATALYST_DATA_SOURCE', 'Declare the catalyst inventory and bed-data source.'));
  return issues;
}
