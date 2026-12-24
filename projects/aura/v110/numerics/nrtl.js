// Standard multicomponent NRTL equations. Inputs are validated, explicit pairs.
// Parameter convention: (A + B*T + C*T²)/(1.98721*T), energies in cal/mol.
export function compileNrtl(compounds, pairs) {
  const n = compounds.length, index = new Map(compounds.map((id, i) => [id, i]));
  const indexed = pairs.map(pair => ({ ...pair, i: index.get(pair.compound1), j: index.get(pair.compound2) }));
  return (temperatureK, moleFractions) => {
    const tau = new Float64Array(n * n), g = new Float64Array(n * n).fill(1);
    for (const pair of indexed) {
      const ij = pair.i * n + pair.j, ji = pair.j * n + pair.i;
      tau[ij] = (pair.A12 + pair.B12 * temperatureK + pair.C12 * temperatureK ** 2) / (1.98721 * temperatureK);
      tau[ji] = (pair.A21 + pair.B21 * temperatureK + pair.C21 * temperatureK ** 2) / (1.98721 * temperatureK);
      g[ij] = Math.exp(-pair.alpha12 * tau[ij]); g[ji] = Math.exp(-pair.alpha12 * tau[ji]);
    }
    const sums = new Float64Array(n), averages = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const weight = moleFractions[i] * g[i * n + j];
        sums[j] += weight; averages[j] += weight * tau[i * n + j];
      }
      averages[j] /= sums[j];
    }
    const lnGamma = Array.from(averages);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
      lnGamma[i] += moleFractions[j] * g[i * n + j] / sums[j] * (tau[i * n + j] - averages[j]);
    return { lnGamma, gamma: lnGamma.map(Math.exp), excessGibbsRT: lnGamma.reduce((sum, value, i) => sum + moleFractions[i] * value, 0) };
  };
}
