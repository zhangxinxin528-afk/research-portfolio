import { NRTL_FIELDS, pairKey } from './nrtl.js';
import { getNrtlParameterBank, inspectNrtlPair, selectNrtlPair } from '../catalog/native-nrtl-bank.js';
import { inspectUnifacMixture } from '../catalog/native-unifac.js';
import { inspectProjectPrPair } from './pr.js';

const bankIds = new Set(getNrtlParameterBank().compounds.map(item => item.id));
const nativePair = (a, b) => bankIds.has(a) && bankIds.has(b) ? inspectNrtlPair(a, b) : null;
export const nrtlInputRecord = record => Object.fromEntries(['compound1', 'compound2', ...NRTL_FIELDS, 'source'].map(key => [key, record[key]]));
export function inspectMixtureData(method, compounds, pairs = []) {
  if (method === 'original-unifac') return { method, ...inspectUnifacMixture(compounds),
    scope: 'Complete group and directed interaction data does not establish experimental mixture accuracy or temperature validity.' };
  if (method === 'peng-robinson') {
    const rows = compounds.flatMap((first, index) => compounds.slice(index + 1).map(second => inspectProjectPrPair(first, second, pairs)));
    return { method, ok: rows.every(row => row.complete), pairs: rows,
      scope: 'Native PR lookup with explicit sourced symmetric constant overrides. Missing pairs use zero kij; zero is an assumption, not a fitted record. Native conflicts remain visible. User temperature ranges are declarations, not experimental accuracy certification.' };
  }
  if (method !== 'nrtl') return { method, ok: null, pairs: [], scope: 'Native model parameters are reported after calculation. This check adds no fitted coefficients.' };
  const rows = [];
  for (const [index, a] of compounds.entries()) for (const b of compounds.slice(index + 1)) {
    const pair = pairs.find(item => pairKey(item.compound1, item.compound2) === pairKey(a, b)), native = nativePair(a, b);
    rows.push({ compounds: [a, b], complete: !!pair && NRTL_FIELDS.every(key => Number.isFinite(pair[key])),
      source: pair?.source ?? '', nativeStatus: native?.status ?? 'missing',
      automaticRecordAvailable: !!native && !!selectNrtlPair(a, b),
      temperatureValidityK: null });
  }
  return { method, ok: rows.every(row => row.complete), pairs: rows,
    scope: 'All seven directed coefficients are required. Conflicting records need explicit selection; missing temperature validity is not inferred.' };
}

export function fillMissingNrtlPairs(pairs) {
  return pairs.map(pair => {
    // A correlation is one record. Never blend a partial user fit with a native fit.
    if (NRTL_FIELDS.some(key => Number.isFinite(pair[key]))) return structuredClone(pair);
    const native = nativePair(pair.compound1, pair.compound2);
    const selected = native && selectNrtlPair(pair.compound1, pair.compound2);
    return selected ? nrtlInputRecord(selected.record) : structuredClone(pair);
  });
}
