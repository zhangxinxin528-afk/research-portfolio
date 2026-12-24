import catalog from '../catalog/native-nrtl.json' with { type: 'json' };
import { DEFAULT_M2_INPUT } from '../m2/input.js';
import { getFullNativeProfileCandidates } from '../catalog/full-native-catalog.js';
import { getNrtlParameterBank, selectNrtlPair } from '../catalog/native-nrtl-bank.js';

export const NRTL_COMPOUNDS = Object.freeze([...new Set([...catalog.compounds, ...getFullNativeProfileCandidates('peng-robinson')])]);
const bankCompounds = new Set(getNrtlParameterBank().compounds.map(compound => compound.id));
export const NRTL_FIELDS = Object.freeze(['A12', 'A21', 'B12', 'B21', 'C12', 'C21', 'alpha12']);
export const NRTL_PAIR_FIELDS = Object.freeze(['compound1', 'compound2', ...NRTL_FIELDS, 'source', 'temperatureRangeK']);
export const nrtlPairs = thermo => thermo.nrtlPairs ?? [{ ...thermo.nrtl, source: thermo.source }];
export const pairKey = (first, second) => [first, second].sort().join('|');

export function createNrtlThermo(compounds) {
  if (compounds.length === 2 && compounds.includes('Water') && compounds.includes('Ethanol'))
    return structuredClone(DEFAULT_M2_INPUT.thermo);
  const pairs = [];
  for (const [i, first] of compounds.entries()) for (const second of compounds.slice(i + 1)) {
    const record = catalog.pairs.find(pair => pairKey(pair.compound1, pair.compound2) === pairKey(first, second))
      ?? (bankCompounds.has(first) && bankCompounds.has(second) ? selectNrtlPair(first, second)?.record : null);
    pairs.push(record ? Object.fromEntries(['compound1', 'compound2', ...NRTL_FIELDS, 'source'].map(key => [key, record[key]]))
      : { compound1: first, compound2: second, ...Object.fromEntries(NRTL_FIELDS.map(key => [key, null])), source: 'Missing parameters — enter sourced coefficients' });
  }
  return { nrtlPairs: pairs, source: `${catalog.provenance.engine} native NRTL table; explicit pairs; no automatic estimation` };
}
