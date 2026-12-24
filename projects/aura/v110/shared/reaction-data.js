import { KNOWN_ELEMENTS, reactionElements, validateReaction } from './reaction.js';
import { getFullNativeCompound } from '../catalog/full-native-catalog.js';
import { validateKineticReaction } from './kinetics.js';
import { validateEquilibriumReaction, validateReactionFormationData } from './equilibrium.js';

// Balance the chosen participants, not an inferred chemical pathway.
export function balanceReaction(stoichiometry, baseCompound) {
  const ids = Object.keys(stoichiometry).filter(id => stoichiometry[id] !== 0);
  if (ids.some(id => !Number.isFinite(stoichiometry[id]))) throw Error('Enter finite coefficients indicating the reactant and product sides.');
  if (!ids.includes(baseCompound) || !(stoichiometry[baseCompound] < 0)) throw Error('Select a participating base reactant.');
  if (ids.some(id => !KNOWN_ELEMENTS[id])) throw Error('Native element data is required for every participant.');
  const unknowns = ids.filter(id => id !== baseCompound);
  const matrix = reactionElements(ids).map(element => [...unknowns.map(id => KNOWN_ELEMENTS[id][element] ?? 0), KNOWN_ELEMENTS[baseCompound][element] ?? 0]);
  const pivots = [];
  for (let column = 0; column < unknowns.length; column++) {
    const row = matrix.findIndex((values, index) => index >= pivots.length && Math.abs(values[column]) > 1e-12);
    if (row < 0) continue;
    [matrix[pivots.length], matrix[row]] = [matrix[row], matrix[pivots.length]];
    const pivot = matrix[pivots.length], divisor = pivot[column];
    for (let i = column; i <= unknowns.length; i++) pivot[i] /= divisor;
    for (const [index, values] of matrix.entries()) if (index !== pivots.length) {
      const factor = values[column];
      for (let i = column; i <= unknowns.length; i++) values[i] -= factor * pivot[i];
    }
    pivots.push(column);
  }
  if (matrix.some(row => row.slice(0, -1).every(value => Math.abs(value) < 1e-12) && Math.abs(row.at(-1)) > 1e-12))
    throw Error('These participants cannot form an element-balanced reaction.');
  if (pivots.length !== unknowns.length) throw Error('Multiple independent reactions are possible. Specify fewer participants or enter the coefficients.');
  const result = { ...stoichiometry, [baseCompound]: -1 };
  for (const [row, column] of pivots.entries()) result[unknowns[column]] = matrix[row].at(-1);
  if (ids.some(id => result[id] * stoichiometry[id] <= 0)) throw Error('The chosen reactant and product sides cannot be balanced.');
  const issues = validateReaction({ baseCompound, stoichiometry: result }, Object.keys(result));
  if (issues.length) throw Error(issues[0].message);
  return result;
}

export function standardReactionThermochemistry(stoichiometry) {
  const entries = Object.entries(stoichiometry).filter(([, coefficient]) => coefficient !== 0);
  const data = entries.map(([id, coefficient]) => ({ id, coefficient, native: getFullNativeCompound(id)?.native }));
  const sum = (field, status) => {
    const missing = data.filter(({ native }) => !native || !['native-recorded', 'elemental-reference'].includes(native[status]));
    return missing.length ? { value: null, missing: missing.map(item => item.id) }
      : { value: data.reduce((total, { coefficient, native }) => total + coefficient * native[field] * native.molecularWeightKgPerKmol / 1000, 0), missing: [] };
  };
  const enthalpy = sum('formationEnthalpyKJPerKg', 'formationEnthalpyStatus');
  const gibbs = sum('formationGibbsEnergyKJPerKg', 'formationGibbsEnergyStatus');
  return { temperatureK: 298.15, standardPressurePa: 101325, reactionBasis: 'One mole of reaction as written',
    standardState: 'Native ideal-gas formation data; not the operating liquid-phase reaction heat',
    enthalpyKJPerMolReaction: enthalpy.value, gibbsKJPerMolReaction: gibbs.value,
    lnK: gibbs.value === null ? null : -gibbs.value * 1000 / (8.31446261815324 * 298.15),
    missingEnthalpy: enthalpy.missing, missingGibbs: gibbs.missing,
    sources: data.map(({ id, native }) => ({ id, nativeDataSha256: native?.nativeDataSha256, source: native?.source })) };
}

const equilibrium = (id, name, baseCompound, stoichiometry) => ({ id, name, kind: 'stoichiometry',
  reaction: { name, type: 'equilibrium', baseCompound, stoichiometry, phase: 'vapor', basis: 'fugacity', equilibriumConstant: { method: 'gibbs' } },
  source: { type: 'Element-balanced equation; native formation data', reference: 'Element-balanced stoichiometry; thermochemistry from the separately identified native compound records', scope: 'Select an operating temperature interval before Apply. This is not a measured kinetic model or a validated industrial route.' } });
export const reactionLibrary = [
  equilibrium('water-gas-shift', 'Water–gas shift', 'Carbon monoxide', { 'Carbon monoxide': -1, Water: -1, 'Carbon dioxide': 1, Hydrogen: 1 }),
  equilibrium('steam-reforming', 'Methane steam reforming', 'Methane', { Methane: -1, Water: -1, 'Carbon monoxide': 1, Hydrogen: 3 }),
  equilibrium('co2-methanol', 'CO₂ to methanol', 'Carbon dioxide', { 'Carbon dioxide': -1, Hydrogen: -3, Methanol: 1, Water: 1 }),
  equilibrium('co-methanol', 'CO to methanol', 'Carbon monoxide', { 'Carbon monoxide': -1, Hydrogen: -2, Methanol: 1 }),
  equilibrium('ammonia-synthesis', 'Ammonia synthesis', 'Nitrogen', { Nitrogen: -1, Hydrogen: -3, Ammonia: 2 }),
  equilibrium('co-methanation', 'CO methanation', 'Carbon monoxide', { 'Carbon monoxide': -1, Hydrogen: -3, Methane: 1, Water: 1 }),
  equilibrium('co2-methanation', 'CO₂ methanation', 'Carbon dioxide', { 'Carbon dioxide': -1, Hydrogen: -4, Methane: 1, Water: 2 }),
  equilibrium('propylene-hydrogenation', 'Propylene hydrogenation', 'Propylene', { Propylene: -1, Hydrogen: -1, Propane: 1 }),
  { id: 'nist-cyclopropane-1990', name: 'Cyclopropane isomerization · NIST', kind: 'measured-kinetics',
    reaction: { name: 'Cyclopropane isomerization', type: 'kinetic', baseCompound: 'CycloPropane', stoichiometry: { CycloPropane: -1, Propylene: 1 },
      phase: 'vapor', basis: 'molar-concentration', temperatureRangeK: [690, 750],
      forward: { preExponentialFactor: 8.04e14, activationEnergyJPerMol: 267726, orders: { CycloPropane: 1 } } },
    source: { type: 'Experimental Arrhenius correlation', url: 'https://kinetics.nist.gov/kinetics/Detail?id=1990HOH%2FKER1414-1417%3A1',
      reference: 'Hohm and Kerl, Ber. Bunsenges. Phys. Chem. 94 (1990), 1414–1417; NIST 1990HOH/KER1414-1417:1',
      temperatureRangeK: [690, 750], pressureRangePa: [70000, 90000], bathGas: 'Cyclopropane', catalyst: 'None reported',
      units: { preExponentialFactor: 's^-1', activationEnergy: 'J/mol', concentration: 'mol/m3', baseReactantConsumption: 'mol/(m3 s)' },
      sourceGasConstantJPerMolK: 8.314472,
      scope: 'First-order gas-phase fit under the recorded experimental conditions. Native CycloPropane formation enthalpy is unqualified; reactor loading remains blocked until independently qualified thermochemical data is available.' } },
];

export function inspectReactionRecord(record, compounds) {
  const missingCompounds = Object.keys(record.reaction.stoichiometry).filter(id => !compounds.includes(id));
  const missingFormationData = validateReactionFormationData(Object.keys(record.reaction.stoichiometry));
  if (record.reaction.type === 'equilibrium' && record.reaction.equilibriumConstant?.method === 'gibbs')
    for (const id of Object.keys(record.reaction.stoichiometry)) if (!['native-recorded', 'elemental-reference'].includes(getFullNativeCompound(id)?.native.formationGibbsEnergyStatus))
      missingFormationData.push({ code: 'EQUILIBRIUM_FORMATION_DATA', message: `Qualified formation Gibbs energy is missing for ${id}.` });
  return { ready: !missingCompounds.length && !missingFormationData.length, missingCompounds, missingFormationData };
}

export function reactionSourceMetadata(source, reaction) {
  if (!source.referenceReaction) return structuredClone(source);
  const canonical = value => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  const keys = Object.keys(source.referenceReaction).filter(key => !['id', 'name'].includes(key));
  const signature = value => JSON.stringify(canonical(Object.fromEntries(keys.map(key => [key, value[key]]))));
  return { ...structuredClone(source), parametersModified: signature(reaction) !== signature(source.referenceReaction) };
}

// Imports use the existing engine grammar. This does not execute expressions.
export function prepareReactionData(document, compounds) {
  if (document?.format !== 'aura-reaction-data-v1' || !Array.isArray(document.records) || !document.records.length)
    throw Error('Use aura-reaction-data-v1 with a nonempty records array.');
  return document.records.map((record, index) => {
    const reaction = { ...record.reaction, id: 'Imported' + (index + 1) };
    const issues = (reaction.type === 'equilibrium' ? validateEquilibriumReaction : validateKineticReaction)(reaction, compounds);
    issues.push(...validateReactionFormationData(Object.entries(reaction.stoichiometry ?? {}).filter(([, value]) => value !== 0).map(([id]) => id)));
    if (issues.length) throw Error(`Record ${index + 1}: ${issues[0].message}`);
    if (!record.source || typeof record.source.reference !== 'string' || !record.source.reference.trim()) throw Error(`Record ${index + 1}: provide a source reference.`);
    return { reaction, source: structuredClone(record.source) };
  });
}
