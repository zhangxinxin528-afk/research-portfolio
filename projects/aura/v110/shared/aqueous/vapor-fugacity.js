// Independently evaluated pure-gas PR equation, with supplied data and an explicit qualification domain.
// This provider does not supply water enthalpy or model multicomponent vapor.
export function createPureVaporFugacity({ criticalTemperatureK, criticalPressurePa, acentricFactor, source,
  temperatureRangeK, pressureRangePa }) {
  if (!(criticalTemperatureK > 0) || !(criticalPressurePa > 0) || !Number.isFinite(acentricFactor) || !source)
    throw new Error('Pure vapor fugacity requires source-tagged critical data.');
  return ({ temperatureK, pressurePa }) => {
    if (!(temperatureK >= temperatureRangeK[0] && temperatureK <= temperatureRangeK[1] &&
      pressurePa >= pressureRangePa[0] && pressurePa <= pressureRangePa[1] && pressurePa > 0)) throw new Error('Pure vapor fugacity is outside its declared qualification range.');
    const reducedT = temperatureK / criticalTemperatureK, reducedP = pressurePa / criticalPressurePa;
    const kappa = .37464 + 1.54226 * acentricFactor - .26992 * acentricFactor ** 2;
    const a = .457235 * reducedP / reducedT ** 2 * (1 + kappa * (1 - Math.sqrt(reducedT))) ** 2;
    const b = .077796 * reducedP / reducedT;
    const c2 = b - 1, c1 = a - 3 * b ** 2 - 2 * b, c0 = b ** 3 + b ** 2 - a * b;
    const p = c1 - c2 ** 2 / 3, q = 2 * c2 ** 3 / 27 - c2 * c1 / 3 + c0;
    const discriminant = (q / 2) ** 2 + (p / 3) ** 3;
    let z;
    if (discriminant >= 0) {
      const root = Math.sqrt(discriminant);
      z = Math.cbrt(-q / 2 + root) + Math.cbrt(-q / 2 - root) - c2 / 3;
    } else {
      const theta = Math.acos(-q / 2 / Math.sqrt(-((p / 3) ** 3)));
      z = Math.max(...[0, 1, 2].map(i => 2 * Math.sqrt(-p / 3) * Math.cos((theta + 2 * Math.PI * i) / 3) - c2 / 3));
    }
    const cubicResidual = z ** 3 + c2 * z ** 2 + c1 * z + c0;
    if (!(z > b) || Math.abs(cubicResidual) > 1e-12) throw new Error('Pure vapor PR root failed its physical-domain/cubic check.');
    const lnPhi = z - 1 - Math.log(z - b) - a / (2 * Math.SQRT2 * b) *
      Math.log((z + (1 + Math.SQRT2) * b) / (z + (1 - Math.SQRT2) * b));
    const phi = Math.exp(lnPhi);
    return { fugacityPa: phi * pressurePa, phi, compressibility: z, cubicResidual, source,
      equationSource: 'https://doi.org/10.1021/i160057a011', withinRange: true,
      scope: 'Pure vapor root of PR with supplied critical constants; declared domain is not an experimental accuracy guarantee.' };
  };
}
