import { KNOWN_ELEMENTS, validateReaction } from './reaction.js';
import { getFullNativeCompound, getReactionDataConsistency } from '../catalog/full-native-catalog.js';

export const EQUILIBRIUM_STANDARD_PRESSURE_PA = 101325;
export const EQUILIBRIUM_MODES = Object.freeze(['isothermal', 'adiabatic', 'outlet-temperature']);

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const identifier = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value);
const issue = (path, code, message) => ({ path, code, message });
const fields = (value, allowed) => Object.keys(value).filter(key => !allowed.includes(key))
  .map(key => issue(key, 'EQUILIBRIUM_FIELD', `Unsupported field: ${key}.`));

export function validateEquilibriumReaction(reaction, compounds) {
  if (!object(reaction)) return [issue('', 'EQUILIBRIUM_REACTION', 'Enter an equilibrium reaction.')];
  const issues = fields(reaction, ['id', 'name', 'type', 'baseCompound', 'stoichiometry', 'phase', 'basis', 'temperatureRangeK', 'equilibriumConstant']);
  if (!identifier(reaction.id)) issues.push(issue('id', 'EQUILIBRIUM_ID', 'Enter a reaction ID using letters, numbers, underscores or hyphens.'));
  if (typeof reaction.name !== 'string' || !reaction.name.trim()) issues.push(issue('name', 'EQUILIBRIUM_NAME', 'Enter a reaction name.'));
  if (reaction.type !== 'equilibrium') issues.push(issue('type', 'EQUILIBRIUM_TYPE', 'Select an equilibrium reaction.'));
  issues.push(...validateReaction({ baseCompound: reaction.baseCompound, stoichiometry: reaction.stoichiometry }, compounds));
  if (!['vapor', 'liquid'].includes(reaction.phase)) issues.push(issue('phase', 'EQUILIBRIUM_PHASE', 'Select vapor or homogeneous liquid equilibrium.'));
  if (reaction.basis !== 'fugacity') issues.push(issue('basis', 'EQUILIBRIUM_BASIS', 'Use dimensionless fugacity relative to 101325 Pa.'));
  const range = reaction.temperatureRangeK;
  if (!Array.isArray(range) || range.length !== 2 || !range.every(finite) || !(range[0] > 0 && range[1] > range[0]))
    issues.push(issue('temperatureRangeK', 'EQUILIBRIUM_TEMPERATURE', 'Enter a positive, increasing temperature range [minimum K, maximum K].'));
  const constant = reaction.equilibriumConstant;
  if (!object(constant)) issues.push(issue('equilibriumConstant', 'EQUILIBRIUM_CONSTANT', 'Select a Gibbs-derived or supplied constant equilibrium constant.'));
  else {
    issues.push(...fields(constant, constant.method === 'constant' ? ['method', 'value'] : ['method'])
      .map(item => ({ ...item, path: `equilibriumConstant.${item.path}` })));
    if (!['gibbs', 'constant'].includes(constant.method)) issues.push(issue('equilibriumConstant.method', 'EQUILIBRIUM_METHOD', 'Select gibbs or constant.'));
    if (constant.method === 'constant' && (!finite(constant.value) || constant.value <= 0))
      issues.push(issue('equilibriumConstant.value', 'EQUILIBRIUM_CONSTANT', 'Enter a finite positive dimensionless K for the supplied stoichiometric equation.'));
  }
  if (constant?.method === 'gibbs' && object(reaction.stoichiometry)) for (const [compound, coefficient] of Object.entries(reaction.stoichiometry))
    if (coefficient !== 0 && !formationAvailable(compound, 'formationGibbsEnergyStatus'))
      issues.push(issue(`stoichiometry.${compound}`, 'EQUILIBRIUM_FORMATION_DATA', `Native Gibbs formation data is missing or an unqualified zero for ${compound}. Supply a sourced constant K or choose another species.`));
  return issues;
}

const formationAvailable = (compound, field) => ['native-recorded', 'elemental-reference'].includes(getFullNativeCompound(compound)?.native[field]);
export function validateReactionFormationData(compounds) {
  return compounds.filter(compound => !formationAvailable(compound, 'formationEnthalpyStatus'))
    .map(compound => issue('compounds', 'REACTION_FORMATION_DATA', `Native formation enthalpy is missing or an unqualified zero for ${compound}; this reaction energy balance is unavailable.`));
}

function validateThermalSpec(spec, allowed) {
  if (!object(spec)) return [issue('', 'EQUILIBRIUM_SPEC', 'Enter a reactor specification.')];
  const issues = fields(spec, allowed);
  if (!EQUILIBRIUM_MODES.includes(spec.mode)) issues.push(issue('mode', 'EQUILIBRIUM_MODE', 'Select isothermal, adiabatic or an imposed outlet temperature.'));
  if (!finite(spec.pressureDropPa) || spec.pressureDropPa < 0) issues.push(issue('pressureDropPa', 'EQUILIBRIUM_PRESSURE_DROP', 'Enter a nonnegative pressure drop in Pa.'));
  if (spec.mode === 'outlet-temperature') {
    if (!finite(spec.outletTemperatureK) || spec.outletTemperatureK <= 0) issues.push(issue('outletTemperatureK', 'EQUILIBRIUM_OUTLET_TEMPERATURE', 'Enter a positive outlet temperature in K.'));
  } else if (Object.hasOwn(spec, 'outletTemperatureK')) issues.push(issue('outletTemperatureK', 'EQUILIBRIUM_TEMPERATURE_MODE', 'Set an outlet temperature only in outlet-temperature mode.'));
  return issues;
}

export function validateEquilibriumReactorSpec(spec, project) {
  const issues = validateThermalSpec(spec, ['reactionSetId', 'mode', 'pressureDropPa', 'outletTemperatureK']);
  if (!object(spec)) return issues;
  const set = Array.isArray(project.reactionSets) ? project.reactionSets.find(set => object(set) && set.id === spec.reactionSetId) : undefined;
  if (!set) issues.push(issue('reactionSetId', 'EQUILIBRIUM_REACTION_SET', 'Select a defined equilibrium reaction set.'));
  else if (!Array.isArray(set.reactionIds) || set.reactionIds.some(id => !Array.isArray(project.reactions) || project.reactions.find(reaction => object(reaction) && reaction.id === id)?.type !== 'equilibrium'))
    issues.push(issue('reactionSetId', 'EQUILIBRIUM_REACTION_TYPE', 'Use equilibrium reactions only in this reactor.'));
  else {
    const phases = new Set(set.reactionIds.map(id => project.reactions.find(reaction => reaction.id === id).phase));
    if (phases.size !== 1) issues.push(issue('reactionSetId', 'EQUILIBRIUM_PHASE_SET', 'Use one reaction phase per equilibrium reaction set.'));
    const liquidNrtl = phases.size === 1 && phases.has('liquid') && project.propertyMethod === 'nrtl' && Array.isArray(project.thermo?.nrtlPairs);
    if (project.propertyMethod !== 'peng-robinson' && !liquidNrtl) issues.push(issue('reactionSetId', 'REACTION_PROPERTY_METHOD', 'Use Peng–Robinson, or homogeneous liquid NRTL with complete sourced nrtlPairs.'));
  }
  return issues;
}

export function validateGibbsReactorSpec(spec, project) {
  const issues = validateThermalSpec(spec, ['mode', 'pressureDropPa', 'outletTemperatureK', 'phase', 'reactiveCompounds']);
  if (!object(spec)) return issues;
  if (!['vapor', 'liquid'].includes(spec.phase)) issues.push(issue('phase', 'GIBBS_PHASE', 'Select one homogeneous vapor or liquid phase.'));
  if (project.propertyMethod !== 'peng-robinson' && !(spec.phase === 'liquid' && project.propertyMethod === 'nrtl' && Array.isArray(project.thermo?.nrtlPairs)))
    issues.push(issue('phase', 'REACTION_PROPERTY_METHOD', 'Use Peng–Robinson, or homogeneous liquid NRTL with complete sourced nrtlPairs.'));
  const compounds = spec.reactiveCompounds;
  if (!Array.isArray(compounds) || compounds.length < 2 || new Set(compounds).size !== compounds.length)
    issues.push(issue('reactiveCompounds', 'GIBBS_COMPOUNDS', 'Select at least two distinct reactive compounds.'));
  else for (const compound of compounds) if (!project.compounds.includes(compound) || !KNOWN_ELEMENTS[compound])
    issues.push(issue('reactiveCompounds', 'GIBBS_COMPOUND', `Select a project compound with native element data: ${compound}.`));
  else if (!formationAvailable(compound, 'formationGibbsEnergyStatus'))
    issues.push(issue('reactiveCompounds', 'GIBBS_FORMATION_DATA', `Native Gibbs formation data is missing or an unqualified zero for ${compound}.`));
  if (Array.isArray(compounds)) for (const compound of compounds) if (!getReactionDataConsistency(compound).reactionElementConsistencyQualified)
    issues.push(issue('reactiveCompounds', 'REACTION_DATA_CONSISTENCY', `Formula, native elements and molecular weight are not consistent or qualified for ${compound}: ${getReactionDataConsistency(compound).issues.map(issue => issue.code).join(', ')}.`));
  return issues;
}

// The quotient uses the actual occupied-phase composition and fugacity, without floors.
export function equilibriumLogQuotient(stoichiometry, moleFractions, fugacityCoefficients, pressurePa) {
  return Object.entries(stoichiometry).filter(([, coefficient]) => coefficient !== 0).reduce((sum, [compound, coefficient]) =>
    sum + coefficient * Math.log(moleFractions[compound] * fugacityCoefficients[compound] * pressurePa / EQUILIBRIUM_STANDARD_PRESSURE_PA), 0);
}

// Each null-space direction conserves every native element. At an interior
// Gibbs minimum its dot product with chemical potentials must vanish.
export function gibbsStationarityResiduals(compounds, chemicalPotentialsRT) {
  const elements = [...new Set(compounds.flatMap(compound => Object.keys(KNOWN_ELEMENTS[compound] ?? {})))];
  const matrix = elements.map(element => compounds.map(compound => KNOWN_ELEMENTS[compound]?.[element] ?? 0)).filter(row => row.some(value => value !== 0));
  const pivots = [];
  for (let column = 0; column < compounds.length && pivots.length < matrix.length; column++) {
    const row = matrix.findIndex((values, index) => index >= pivots.length && Math.abs(values[column]) > 1e-12);
    if (row < 0) continue;
    const index = pivots.length; [matrix[index], matrix[row]] = [matrix[row], matrix[index]];
    const divisor = matrix[index][column]; matrix[index] = matrix[index].map(value => value / divisor);
    for (let other = 0; other < matrix.length; other++) if (other !== index) {
      const factor = matrix[other][column]; matrix[other] = matrix[other].map((value, i) => value - factor * matrix[index][i]);
    }
    pivots.push(column);
  }
  return compounds.flatMap((compound, column) => {
    if (pivots.includes(column)) return [];
    const direction = compounds.map(() => 0); direction[column] = 1;
    pivots.forEach((pivot, row) => { direction[pivot] = -matrix[row][column]; });
    const scale = direction.reduce((sum, value) => sum + Math.abs(value), 0);
    return [{ compound, direction, residual: direction.reduce((sum, value, i) => value === 0 ? sum : sum + value * chemicalPotentialsRT[compounds[i]], 0) / scale }];
  });
}
