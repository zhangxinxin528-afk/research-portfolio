import bank from './native-nrtl-bank.json' with { type: 'json' };
import sourceLabels from './native-nrtl-source-labels.json' with { type: 'json' };

const key = (first, second) => JSON.stringify([first, second].sort());
const ids = new Set(bank.compounds.map(compound => compound.id));
const pairs = new Map(bank.pairs.map(pair => [key(...pair.compounds), pair]));
const legacy = new Map(bank.legacyPairs.map(pair => [key(pair.record.compound1, pair.record.compound2), pair]));
export const getNrtlParameterBank = () => structuredClone(bank);
export const getNrtlBankDescriptor = () => structuredClone({ counts: bank.counts, fields: bank.fields,
  convention: bank.convention, source: bank.source, selectionPolicy: bank.selectionPolicy, verification: bank.verification,
  resourceSourceLabels: { records: Object.keys(sourceLabels.records).length,
    scope: 'Pinned native resource names, rows and hashes. Empty original bibliography fields remain empty; literature citations and temperature validity are not inferred.' } });

export function inspectNrtlPair(first, second) {
  if (!ids.has(first) || !ids.has(second) || first === second) throw new Error('Select two distinct, nonempty native compound IDs.');
  const pair = pairs.get(key(first, second));
  if (!pair) return null;
  return structuredClone({ ...pair, records: pair.records.map(record => ({ ...record,
    ...(sourceLabels.records[record.recordId] ? { sourceAnnotation: sourceLabels.records[record.recordId].sourceAnnotation } : {}) })),
    legacy: legacy.get(key(first, second)) ?? null,
    convention: bank.convention, verification: bank.verification });
}

export function selectNrtlPair(first, second, { recordId } = {}) {
  const pair = inspectNrtlPair(first, second);
  if (!pair) return null;
  const chosenId = recordId === undefined ? pair.legacy?.nativeRecordId ?? pair.selectedRecordId : recordId;
  if (chosenId === null && recordId === undefined) return null;
  const native = pair.records.find(record => record.recordId === chosenId);
  if (!native) throw new Error('The selected NRTL record ID does not belong to this compound pair.');
  const selection = recordId !== undefined ? 'explicit' : pair.legacy ? 'legacy' : 'consistent';
  let record;
  if (selection === 'legacy') record = pair.legacy.record;
  else {
    const reversed = first !== native.direction[0], values = reversed
      ? ['A21', 'A12', 'B21', 'B12', 'C21', 'C12', 'alpha12'] : bank.fields;
    record = { compound1: first, compound2: second,
      ...Object.fromEntries(bank.fields.map((field, index) => [field, native.parameter[values[index]]])),
      source: native.parameter.source || native.sourceAnnotation?.label || '' };
  }
  return { record, selection, provenance: { nativeRecordId: native.recordId, nativeDirection: native.direction,
    nativeKeys: native.nativeKeys, nativeParameter: native.parameter, sourceRows: native.sourceRows,
    resources: structuredClone(bank.source.resources), auditSha256: bank.source.auditSha256, convention: bank.convention,
    ...(native.sourceAnnotation && selection !== 'legacy' ? { sourceAnnotation: native.sourceAnnotation } : {}) }, verification: pair.verification };
}
