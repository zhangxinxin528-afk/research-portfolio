// A complete batch enthalpy provider owns solution excess enthalpy and the reference convention.
// Equilibrium reaction delta_h values alone do not define stream enthalpy.
export async function batchEnthalpy(provider, state, vaporWaterMol = 0) {
  if (!provider) return { status: 'UNAVAILABLE', reason: 'A source-tagged complete batch enthalpy model is required, including solution excess enthalpy, mineral and vapor contributions.' };
  const value = await provider({ state, vaporWaterMol });
  if (!value.source || !Number.isFinite(value.enthalpyJ) || !value.reference || value.withinRange !== true)
    throw new Error('Batch enthalpy requires a finite value, source, common reference and affirmative validity-range check.');
  return { status: 'CALCULATED', ...value };
}

export async function batchEnergyBalance(provider, inlet, outlet, vaporWaterMol, basisTimeS) {
  const initial = await batchEnthalpy(provider, inlet), final = await batchEnthalpy(provider, outlet, vaporWaterMol);
  if (initial.status === 'UNAVAILABLE') return initial;
  if (initial.reference !== final.reference) throw new Error('Inlet and outlet batch enthalpies must use the same reference.');
  const dutyJ = final.enthalpyJ - initial.enthalpyJ;
  return { status: 'CALCULATED', dutyJ, heatDutyW: basisTimeS === undefined ? null : dutyJ / basisTimeS,
    inletEnthalpyJ: initial.enthalpyJ, outletAndVaporEnthalpyJ: final.enthalpyJ,
    reference: initial.reference, sources: [initial.source, final.source],
    heatCapacityJPerK: final.heatCapacityJPerK ?? null };
}

// A bracket must contain a sign change. Termination always checks the physical residual.
export async function solveProcessRoot(evaluate, bracket, tolerance, maximumIterations = 80) {
  let [lower, upper] = bracket;
  if (!(lower > 0 && upper > lower && tolerance > 0)) throw new Error('Supply a positive ordered bracket and residual tolerance.');
  let a = await evaluate(lower), b = await evaluate(upper), evaluations = 2;
  if (![a.residual, b.residual].every(Number.isFinite)) throw new Error('Process residual must be finite.');
  const accepted = point => Math.abs(point.residual) <= tolerance;
  if (accepted(a)) return { ...a, evaluations };
  if (accepted(b)) return { ...b, evaluations };
  if (!(a.residual * b.residual < 0)) throw new Error('Process residual is not bracketed; no equilibrium root was selected.');
  for (let i = 0; i < maximumIterations; i++) {
    const middle = (lower + upper) / 2, point = await evaluate(middle); evaluations++;
    if (!Number.isFinite(point.residual)) throw new Error('Process residual must be finite.');
    if (accepted(point)) return { ...point, evaluations };
    if (a.residual * point.residual < 0) { upper = middle; b = point; }
    else { lower = middle; a = point; }
  }
  throw new Error('Process root did not reach the specified physical residual.');
}
