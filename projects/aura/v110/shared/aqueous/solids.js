// Mass-flow adapters; no dissolution or precipitation is inferred from a species name.
const scale = (values, fraction) => Object.fromEntries(Object.entries(values).map(([id, rate]) => [id, rate * fraction]));
const add = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(id => [id, (a[id] ?? 0) + (b[id] ?? 0)]));

// Constant cake-resistance cycle model; SI input, same algebra in design and rating.
export function cakeFilter({ solidMassFlowKgPerS, specificCakeResistanceMPerKg, mediumResistancePerM,
  cycleTimeS, submergedAreaFraction, slurryConcentrationKgPerM3, viscosityPaS, pressureDropPa, areaM2 }) {
  const n = 1 / cycleTimeS;
  const medium = n * mediumResistancePerM;
  const solidLoad = solidMassFlowKgPerS * specificCakeResistanceMPerKg;
  const coefficient = 2 * slurryConcentrationKgPerM3 * specificCakeResistanceMPerKg * submergedAreaFraction * n / viscosityPaS;
  if (pressureDropPa !== undefined) {
    const root = Math.sqrt(coefficient * pressureDropPa + medium ** 2);
    // Rationalized subtraction avoids loss of precision when medium resistance dominates.
    return { areaM2: solidLoad * (root + medium) / (coefficient * pressureDropPa), pressureDropPa };
  }
  const cake = solidLoad / areaM2;
  return { areaM2, pressureDropPa: (cake ** 2 + 2 * medium * cake) / coefficient };
}

export function filterSlurry({ liquidKgPerH, suspendedSolidKgPerH, solidCaptureFraction, liquidToCakeFraction }) {
  for (const f of [solidCaptureFraction, liquidToCakeFraction]) if (!(f >= 0 && f <= 1)) throw new Error('Filter split fractions must be between zero and one.');
  return {
    cake: { liquidKgPerH: scale(liquidKgPerH, liquidToCakeFraction), suspendedSolidKgPerH: scale(suspendedSolidKgPerH, solidCaptureFraction) },
    filtrate: { liquidKgPerH: scale(liquidKgPerH, 1 - liquidToCakeFraction), suspendedSolidKgPerH: scale(suspendedSolidKgPerH, 1 - solidCaptureFraction) },
    scope: 'Specified component mass splits for existing solids; dissolved ions follow liquid, with no chemistry, particle-size kinetics or thermal prediction.' };
}

export function dryCake({ cake, waterId, waterRemovalKgPerH, isothermalWaterEnthalpies }) {
  if (!(waterRemovalKgPerH >= 0 && waterRemovalKgPerH <= cake.liquidKgPerH[waterId])) throw new Error('Dryer water removal must not exceed incoming liquid water.');
  const liquidKgPerH = { ...cake.liquidKgPerH, [waterId]: cake.liquidKgPerH[waterId] - waterRemovalKgPerH };
  let duty = { status: 'UNAVAILABLE', reason: 'Supply source-tagged liquid/vapor water enthalpies at the same inlet/outlet temperature.' };
  if (isothermalWaterEnthalpies) {
    const { liquidJPerKg, vaporJPerKg, source } = isothermalWaterEnthalpies;
    if (!Number.isFinite(liquidJPerKg) || !Number.isFinite(vaporJPerKg) || !source) throw new Error('Dryer enthalpies require numeric liquid/vapor values and a source.');
    duty = { status: 'SPECIFIED_ISOTHERMAL_ENTHALPY_BALANCE', heatDutyW: waterRemovalKgPerH / 3600 * (vaporJPerKg - liquidJPerKg), source };
  }
  return { product: { liquidKgPerH, suspendedSolidKgPerH: { ...cake.suspendedSolidKgPerH } },
    vaporKgPerH: { [waterId]: waterRemovalKgPerH }, duty,
    scope: 'Specified isothermal water removal; all other components assumed nonvolatile and inert. No gas sizing, drying kinetics, boiling-point elevation, post-drying salt equilibrium or depletion-limit phase prediction.' };
}

export function componentMassResidual(input, outputs) {
  const feed = add(input.liquidKgPerH, input.suspendedSolidKgPerH);
  const outlet = outputs.reduce((sum, s) => add(sum, add(s.liquidKgPerH ?? {}, s.suspendedSolidKgPerH ?? s.vaporKgPerH ?? {})), {});
  return Object.fromEntries([...new Set([...Object.keys(feed), ...Object.keys(outlet)])].map(id => [id, (feed[id] ?? 0) - (outlet[id] ?? 0)]));
}
