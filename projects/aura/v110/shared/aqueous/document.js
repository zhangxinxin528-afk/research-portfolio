export function createAqueousDocument(request, result = null) {
  return { format: 'aura-aqueous-project', schemaVersion: 1, request: structuredClone(request), result: structuredClone(result) };
}

export function parseAqueousDocument(text) {
  const value = JSON.parse(text);
  if (value.format !== 'aura-aqueous-project') return createAqueousDocument(value);
  if (value.schemaVersion !== 1) throw new Error('Unsupported aqueous project version.');
  return value;
}
