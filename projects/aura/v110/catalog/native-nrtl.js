import catalog from './native-nrtl.json' with { type: 'json' };
export const getNrtlParameterCatalog = () => structuredClone(catalog);
