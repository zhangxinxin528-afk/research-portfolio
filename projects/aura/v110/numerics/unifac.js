// Original UNIFAC, Fredenslund et al. (1975), doi:10.1002/aic.690210607.
// Inputs: validated subgroup counts, R/Q and directed main-group a_mk in kelvin.
export function compileOriginalUnifac(compounds, data) {
  const ids = [...new Set(compounds.flatMap(id => Object.keys(data.compounds[id])))];
  const groups = ids.map(id => data.groups[id]), n = compounds.length, m = ids.length;
  const counts = compounds.map(id => ids.map(group => data.compounds[id][group] ?? 0));
  const r = counts.map(row => row.reduce((sum, count, k) => sum + count * groups[k].r, 0));
  const q = counts.map(row => row.reduce((sum, count, k) => sum + count * groups[k].q, 0));
  const surface = counts.map((row, i) => row.map((count, k) => count * groups[k].q / q[i]));
  const energies = groups.flatMap(first => groups.map(second => first.mainGroup === second.mainGroup
    ? 0 : data.interactions[first.mainGroup][second.mainGroup]));
  let previousTemperature, psi, pure;
  function groupActivity(theta) {
    const sums = groups.map((_, k) => theta.reduce((sum, value, j) => sum + value * psi[j * m + k], 0));
    return groups.map((group, k) => group.q * (1 - Math.log(sums[k])
      - theta.reduce((sum, value, j) => sum + value * psi[k * m + j] / sums[j], 0)));
  }
  return (temperatureK, moleFractions) => {
    if (temperatureK !== previousTemperature) {
      psi = energies.map(value => Math.exp(-value / temperatureK));
      pure = surface.map(groupActivity); previousTemperature = temperatureK;
    }
    const averageR = r.reduce((sum, value, i) => sum + moleFractions[i] * value, 0);
    const averageQ = q.reduce((sum, value, i) => sum + moleFractions[i] * value, 0);
    const theta = groups.map((_, k) => counts.reduce((sum, row, i) => sum + moleFractions[i] * row[k] * groups[k].q, 0) / averageQ);
    const mixture = groupActivity(theta);
    const lnGamma = Array.from({ length: n }, (_, i) => {
      const volume = r[i] / averageR, area = q[i] / averageQ, ratio = volume / area;
      return 1 - volume + Math.log(volume) - 5 * q[i] * (1 - ratio + Math.log(ratio))
        + counts[i].reduce((sum, count, k) => sum + count * (mixture[k] - pure[i][k]), 0);
    });
    return { lnGamma, gamma: lnGamma.map(Math.exp),
      excessGibbsRT: lnGamma.reduce((sum, value, i) => sum + moleFractions[i] * value, 0) };
  };
}
