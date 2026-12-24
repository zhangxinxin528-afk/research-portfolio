import candidate from './native-dynamic-catalog.json' with { type: 'json' };

// Shared source metadata. Released browser scope is controlled by its acceptance manifest.
export function getNativeDynamicCatalog() {
  return structuredClone(candidate);
}

export function getNativeDynamicCompound(id) {
  return structuredClone(candidate.entries.find(entry => entry.catalog.id === id));
}

export function getNativeDynamicProfileCandidates(profileId) {
  return candidate.entries.filter(entry => entry.candidateProfiles.includes(profileId)).map(entry => entry.catalog.id);
}
