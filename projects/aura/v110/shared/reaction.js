import { getFullNativeCatalog, getFullNativeProfileCandidates, getReactionDataConsistency } from '../catalog/full-native-catalog.js';

export const DEFAULT_REACTION = Object.freeze({ baseCompound: 'Methane',
  stoichiometry: Object.freeze({ Methane: -1, Water: -2, 'Carbon dioxide': 1, Hydrogen: 4 }) });

// Native identities, not a parser for display formulas such as HOH.
const nativeEntries = getFullNativeCatalog().entries;
const reactionCompounds = new Set(getFullNativeProfileCandidates('peng-robinson'));
export const KNOWN_ELEMENTS = Object.freeze(Object.fromEntries(nativeEntries.filter(entry => {
  const counts = Object.values(entry.native.elements).map(Number);
  return counts.length > 0 && counts.every(count => Number.isFinite(count) && count >= 0) && counts.some(count => count > 0);
}).map(entry => [entry.catalog.id, Object.freeze({ C: 0, H: 0, O: 0, N: 0,
  ...Object.fromEntries(Object.entries(entry.native.elements).map(([element, count]) => [element, Number(count)])) })])));
export const reactionElements = compounds => [...new Set(compounds.flatMap(compound => Object.keys(KNOWN_ELEMENTS[compound] ?? {})))];

export function validateReaction(reaction, selectedCompounds) {
  const issues = [], add = (path, code, message) => issues.push({ path, code, message });
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!object(reaction)) return [{ path: '', code: 'REACTION', message: 'Enter reaction stoichiometry and the base reactant.' }];
  for (const key of Object.keys(reaction)) if (!['baseCompound', 'stoichiometry'].includes(key))
    add(key, 'REACTION_FIELD', `Unsupported reaction field: ${key}.`);
  if (!object(reaction.stoichiometry)) {
    add('stoichiometry', 'REACTION_STOICHIOMETRY', 'Enter reaction stoichiometric coefficients.');
    return issues;
  }
  const entries = Object.entries(reaction.stoichiometry);
  for (const [compound, coefficient] of entries) {
    if (!reactionCompounds.has(compound) || !Object.hasOwn(KNOWN_ELEMENTS, compound))
      add(`stoichiometry.${compound}`, 'REACTION_COMPOUND', `Gas-phase PR reactions require qualified native property and element data for ${compound}.`);
    else if (!selectedCompounds.includes(compound))
      add(`stoichiometry.${compound}`, 'REACTION_COMPOUNDS', `Add ${compound} to the project compounds.`);
    if (coefficient !== 0 && !getReactionDataConsistency(compound).reactionElementConsistencyQualified)
      add(`stoichiometry.${compound}`, 'REACTION_DATA_CONSISTENCY', `Formula, native elements and molecular weight are not consistent or qualified for ${compound}: ${getReactionDataConsistency(compound).issues.map(issue => issue.code).join(', ')}.`);
    if (typeof coefficient !== 'number' || !Number.isFinite(coefficient))
      add(`stoichiometry.${compound}`, 'REACTION_COEFFICIENT', 'Stoichiometric coefficients must be finite: negative for reactants, positive for products, and zero for nonparticipants.');
  }
  if (!(Object.hasOwn(reaction.stoichiometry, reaction.baseCompound) && reaction.stoichiometry[reaction.baseCompound] < 0))
    add('baseCompound', 'REACTION_BASE', 'The base compound must be a reactant with a negative coefficient.');
  if (!entries.some(([, value]) => value > 0) || !entries.some(([, value]) => value < 0))
    add('stoichiometry', 'REACTION_SIDES', 'A reaction requires at least one reactant and one product.');
  if (entries.some(([, value]) => value !== 0) && entries.every(([compound, value]) => Object.hasOwn(KNOWN_ELEMENTS, compound) && Number.isFinite(value))) {
    // Normalize by coefficient scale so scaling an equation does not change
    // whether its atom balance passes floating-point roundoff tolerance.
    const scale = Math.max(...entries.map(([, value]) => Math.abs(value)));
    for (const element of reactionElements(entries.map(([compound]) => compound))) {
      const residual = entries.reduce((total, [compound, value]) => total + value / scale * (KNOWN_ELEMENTS[compound][element] ?? 0), 0);
      if (Math.abs(residual) > 1e-10) add('stoichiometry', 'REACTION_BALANCE', `${element} is not balanced. Adjust the stoichiometric coefficients.`);
    }
  }
  return issues;
}
