// Molecular weights use kg/kmol, matching the DWSIM compound catalog.
export function convertFractions(fractions, fromBasis, toBasis, molecularWeights) {
  if (fromBasis === toBasis) return { ...fractions };
  const amounts = Object.entries(fractions).map(([id, value]) => [id,
    fromBasis === 'mass' ? value / molecularWeights[id] : value * molecularWeights[id]]);
  const total = amounts.reduce((sum, [, value]) => sum + value, 0);
  return Object.fromEntries(amounts.map(([id, value]) => [id, value / total]));
}

export function mixtureMolecularWeight(massFractions, molecularWeights) {
  let mass = 0, moles = 0;
  for (const [id, fraction] of Object.entries(massFractions)) {
    mass += fraction;
    moles += fraction / molecularWeights[id];
  }
  return mass / moles;
}

export function massToMolarFlow(massFlowKgPerS, massFractions, molecularWeights) {
  return massFlowKgPerS * 1000 / mixtureMolecularWeight(massFractions, molecularWeights);
}

export function molarToMassFlow(molarFlowMolPerS, massFractions, molecularWeights) {
  return molarFlowMolPerS * mixtureMolecularWeight(massFractions, molecularWeights) / 1000;
}
