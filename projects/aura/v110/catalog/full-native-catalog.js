import table from './full-native-catalog.json' with { type: 'json' };
import consistency from './reaction-consistency-index.json' with { type: 'json' };

const compounds = new Map(table.entries.map(entry => [entry.catalog.id, entry]));

export function getFullNativeCatalog() {
  return structuredClone(table);
}

export function getFullNativeCompound(id) {
  return structuredClone(compounds.get(id));
}

export function getReactionDataConsistency(id) {
  const record = consistency.records[id];
  return record?.nativeDataSha256 === compounds.get(id)?.native.nativeDataSha256 ? structuredClone(record)
    : { status: 'UNQUALIFIED', reactionElementConsistencyQualified: false, issues: [{ code: 'SOURCE_RECORD_CHANGED' }] };
}

export function getFullNativeProfileCandidates(profileId) {
  return table.entries.filter(entry => entry.candidateProfiles.includes(profileId)).map(entry => entry.catalog.id);
}

export function searchFullNativeCatalog(query = '') {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return table.entries.filter(entry => {
    const text = [entry.catalog.id, entry.catalog.label, entry.catalog.formula, entry.native.formula,
      entry.native.cas, entry.native.source.currentDatabase].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  }).map(entry => structuredClone(entry));
}
