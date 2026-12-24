import data from './native-unifac.json' with { type: 'json' };
import { inspectUnifacModel } from '../shared/unifac.js';

export const UNIFAC_COMPOUNDS = Object.freeze(Object.keys(data.compounds)
  .filter(id => inspectUnifacModel([id], data).ok));

export function inspectUnifacMixture(compounds) {
  return inspectUnifacModel(compounds, data);
}

export function getUnifacCompoundInfo(id) {
  return { groups: structuredClone(data.compounds[id] ?? {}),
    ...inspectUnifacMixture([id]), source: data.source.engine, theory: data.source.theory,
    applicability: 'Original UNIFAC group parameters. Temperature validity and measured mixture accuracy are not established by catalog presence.' };
}

export function getUnifacParameterData() { return structuredClone(data); }
