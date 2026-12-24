export const PIPE_HYDRAULICS_MODEL = 'Darcy-Weisbach-EPANET-2.2';
export const PIPE_HYDRAULICS_SOURCES = Object.freeze([
  'https://usepa.github.io/EPANET2.2/3_network_model.html',
  'https://usepa.github.io/EPANET2.2/12_analysis_algorithms.html',
]);
const gravity = 9.80665;

// The documented laminar, Dunlop transition and Swamee–Jain turbulent forms.
export function darcyFrictionFactor(reynolds, relativeRoughness) {
  if (reynolds === 0) return { factor: 0, regime: 'stationary' };
  if (reynolds <= 2000) return { factor: 64 / reynolds, regime: 'laminar' };
  if (reynolds >= 4000) return { factor: .25 / Math.log10(relativeRoughness / 3.7 + 5.74 / reynolds ** .9) ** 2,
    regime: 'turbulent' };
  const r = reynolds / 2000, ab = .00328895476345399058690, aa = -1.5634601348517065795;
  const y2 = relativeRoughness / 3.7 + ab, y3 = -2 * Math.log10(y2), fa = 1 / y3 ** 2;
  const fb = fa * (2 - aa * ab / (y2 * y3));
  const x1 = 7 * fa - fb, x2 = .128 - 17 * fa + 2.5 * fb;
  const x3 = -.128 + 13 * fa - 2 * fb, x4 = .032 - 3 * fa + .5 * fb;
  return { factor: x1 + r * (x2 + r * (x3 + r * x4)), regime: 'transitional' };
}

/** Rating at a supplied constant-density, single-liquid state. All inputs are SI. */
export function calculatePipeHydraulics(request) {
  const { fluid, massFlowKgPerS, diameterM, lengthM, roughnessM, minorLossCoefficient = 0, elevationChangeM = 0 } = request;
  if (fluid.phase !== 'liquid' || typeof fluid.source !== 'string' || !fluid.source.trim())
    throw new Error('Supply a single-liquid density/viscosity state and its source.');
  for (const [name, value, positive] of [
    ['densityKgPerM3', fluid.densityKgPerM3, true], ['dynamicViscosityPaS', fluid.dynamicViscosityPaS, true],
    ['diameterM', diameterM, true], ['massFlowKgPerS', massFlowKgPerS, false], ['lengthM', lengthM, false],
    ['roughnessM', roughnessM, false], ['minorLossCoefficient', minorLossCoefficient, false],
  ]) if (!Number.isFinite(value) || (positive ? value <= 0 : value < 0)) throw new Error(`${name}: supply a finite ${positive ? 'positive' : 'nonnegative'} SI value.`);
  if (!Number.isFinite(elevationChangeM) || roughnessM >= diameterM / 2)
    throw new Error('Supply a finite elevation change and roughness smaller than the pipe radius.');
  const density = fluid.densityKgPerM3, areaM2 = Math.PI * diameterM ** 2 / 4;
  const volumeFlowM3PerS = massFlowKgPerS / density, velocityMPerS = volumeFlowM3PerS / areaM2;
  const reynolds = density * velocityMPerS * diameterM / fluid.dynamicViscosityPaS;
  const friction = darcyFrictionFactor(reynolds, roughnessM / diameterM), dynamicPressurePa = density * velocityMPerS ** 2 / 2;
  const wallPressureLossPa = friction.factor * lengthM / diameterM * dynamicPressurePa;
  const minorPressureLossPa = minorLossCoefficient * dynamicPressurePa, elevationPressureChangePa = density * gravity * elevationChangeM;
  const dissipativePressureLossPa = wallPressureLossPa + minorPressureLossPa;
  return { model: PIPE_HYDRAULICS_MODEL, areaM2, volumeFlowM3PerS, velocityMPerS, reynolds,
    darcyFrictionFactor: friction.factor, flowRegime: friction.regime, wallPressureLossPa, minorPressureLossPa,
    elevationPressureChangePa, pressureDropPa: dissipativePressureLossPa + elevationPressureChangePa,
    dissipativeHeadLossM: dissipativePressureLossPa / (density * gravity),
    dissipatedHydraulicPowerW: dissipativePressureLossPa * volumeFlowM3PerS,
    sources: PIPE_HYDRAULICS_SOURCES, fluidSource: fluid.source,
    scope: 'Fully filled circular pipe; steady forward Newtonian liquid flow with supplied constant density and viscosity. Transitional friction is an empirical interpolation. No two-phase flow, cavitation, compressible gas, heat transfer or native thermodynamic/flowsheet coupling.' };
}
