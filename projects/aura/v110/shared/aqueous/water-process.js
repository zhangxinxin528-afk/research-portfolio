import { waterIf97, waterSaturationTemperature, waterSaturationPressure, waterIf97Source } from './water-if97.js';

// Equilibrium thermal unit: pure free water and declared insoluble, nonadsorbing, nonvolatile inert solids.
// A constant-Cp incompressible solid has dh = Cp dT + dP/rho; a dissolved salt is not an inert solid.
export function calculateWaterProcess({ kind, inlet, pressurePa, waterRemovalKg, dutyJ, basisTimeS }) {
  if (!['water-evaporator', 'inert-wet-solid-dryer'].includes(kind)) throw new Error('Choose water-evaporator or inert-wet-solid-dryer.');
  if (!(inlet.waterKg > 0) || !Number.isFinite(inlet.waterKg)) throw new Error('Supply positive free-water mass.');
  if ((waterRemovalKg === undefined) === (dutyJ === undefined)) throw new Error('Specify exactly one of waterRemovalKg or dutyJ.');
  if (basisTimeS !== undefined && (!(basisTimeS > 0) || !Number.isFinite(basisTimeS))) throw new Error('Supply a finite positive batch-to-flow basis time.');
  const temperatureK = waterSaturationTemperature(pressurePa);
  if (temperatureK > 623.15) throw new Error('Thermal water unit is limited to region 1/2 saturation temperatures at or below 623.15 K.');
  const feedWater = waterIf97(inlet.temperatureK, inlet.pressurePa, 'liquid');
  const liquid = waterIf97(temperatureK, pressurePa, 'liquid'), vapor = waterIf97(temperatureK, pressurePa, 'vapor');
  const solids = inlet.solids ?? [];
  for (const solid of solids) {
    if (solid.inert !== true || solid.insoluble !== true || solid.nonadsorbing !== true || solid.nonvolatile !== true)
      throw new Error(`${solid.id}: this unit requires explicitly inert, insoluble, nonadsorbing and nonvolatile solids.`);
    if (!(solid.massKg >= 0) || !Number.isFinite(solid.massKg) || !(solid.heatCapacityJPerKgK > 0) ||
      !(solid.densityKgPerM3 > 0) || ![solid.heatCapacityJPerKgK, solid.densityKgPerM3].every(Number.isFinite) || !solid.source)
      throw new Error(`${solid.id}: source-tagged solid mass, constant Cp and density are required.`);
    for (const t of [inlet.temperatureK, temperatureK]) if (!(t >= solid.temperatureRangeK[0] && t <= solid.temperatureRangeK[1]))
      throw new Error(`${solid.id}: temperature is outside its caloric-data range.`);
    for (const p of [inlet.pressurePa, pressurePa]) if (!(p >= solid.pressureRangePa[0] && p <= solid.pressureRangePa[1]))
      throw new Error(`${solid.id}: pressure is outside its caloric-data range.`);
  }
  const solidH = (t, p) => solids.reduce((sum, s) => sum + s.massKg * (s.heatCapacityJPerKgK * (t - inlet.temperatureK) + p / s.densityKgPerM3), 0);
  const inletEnthalpyJ = inlet.waterKg * feedWater.enthalpyJPerKg + solidH(inlet.temperatureK, inlet.pressurePa);
  const noVaporEnthalpyJ = inlet.waterKg * liquid.enthalpyJPerKg + solidH(temperatureK, pressurePa);
  const sensibleDutyJ = noVaporEnthalpyJ - inletEnthalpyJ, latentHeatJPerKg = vapor.enthalpyJPerKg - liquid.enthalpyJPerKg;
  const fullyVaporizedDutyJ = inlet.waterKg * vapor.enthalpyJPerKg + solidH(temperatureK, pressurePa) - inletEnthalpyJ;
  // Evaluate exact phase endpoints with the same energy expression used to export them.
  const evaporatedKg = waterRemovalKg === undefined ? dutyJ === sensibleDutyJ ? 0 : dutyJ === fullyVaporizedDutyJ ? inlet.waterKg :
    (dutyJ - sensibleDutyJ) / latentHeatJPerKg : waterRemovalKg;
  if (!(evaporatedKg >= 0 && evaporatedKg <= inlet.waterKg) || !Number.isFinite(evaporatedKg))
    throw new Error('Water removal or duty is outside the saturated liquid/vapor mass range; superheated dry-product and sub-boiling heating need a different specification.');
  const liquidWaterKg = inlet.waterKg - evaporatedKg;
  const outletEnthalpyJ = liquidWaterKg * liquid.enthalpyJPerKg + evaporatedKg * vapor.enthalpyJPerKg + solidH(temperatureK, pressurePa);
  const heatDutyJ = dutyJ === undefined ? outletEnthalpyJ - inletEnthalpyJ : dutyJ;
  const residualJ = outletEnthalpyJ - inletEnthalpyJ - heatDutyJ;
  const checks = [
    { name: 'Free-water mass', residual: inlet.waterKg - liquidWaterKg - evaporatedKg, bound: 1e-12 * Math.max(1, inlet.waterKg) },
    { name: 'Liquid/vapor saturation pressure', residual: waterSaturationPressure(temperatureK) - pressurePa, bound: 1e-10 * pressurePa },
    { name: 'Complete thermal energy', residual: residualJ, bound: 1e-10 * Math.max(1, Math.abs(inletEnthalpyJ), Math.abs(outletEnthalpyJ)) }
  ].map(check => ({ ...check, pass: Number.isFinite(check.residual) && Math.abs(check.residual) <= check.bound }));
  return { kind, status: checks.every(check => check.pass) ? 'PASS' : 'FAIL', temperatureK, pressurePa,
    product: { liquidWaterKg, solids: solids.map(solid => ({ id: solid.id, massKg: solid.massKg })) },
    vapor: { species: 'H2O', massKg: evaporatedKg }, inletEnthalpyJ, outletEnthalpyJ, dutyJ: heatDutyJ,
    heatDutyW: basisTimeS === undefined ? null : heatDutyJ / basisTimeS, sensibleDutyJ, fullyVaporizedDutyJ, latentHeatJPerKg,
    caloric: { feedWater, liquid, vapor, solidModel: 'Source-tagged constant-Cp incompressible solid, dh=Cp dT+dP/rho' }, checks,
    sources: [waterIf97Source, ...solids.map(solid => solid.source)],
    scope: 'Equilibrium pure-water evaporation/boiling of a specified batch, optionally with qualified inert free-water wet solids. Exact material/enthalpy ledger for the stated models. No dissolved salts, capillary/bound water, adsorption, crystallization, carrier-gas sizing, particle transport, drying kinetics, heat-transfer area or residence-time prediction.' };
}
