/** Explicit M2 tolerances. DWSIM Vessel in the upstream sample leaves a
 * roughly 7.1e-6 kg/s split residual; 2e-5 kg/s covers that observed solver
 * precision while still reporting the actual residual in every check. */
export const M2_TOLERANCES = Object.freeze({
  temperatureK: { atol: 0.02, rtol: 1e-7 },
  pressurePa: { atol: 2, rtol: 1e-7 },
  massFlowKgPerS: { atol: 2e-5, rtol: 1e-5 },
  massFraction: { atol: 1e-8, rtol: 1e-8 },
  heatDutyKW: { atol: 0.1, rtol: 1e-4 },
  energyFlowKW: { atol: 0.1, rtol: 1e-4 },
  thermoParameter: { atol: 1e-10, rtol: 1e-10 },
  phaseFraction: { atol: 1e-5, rtol: 1e-5 },
});
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const componentNames = ["Water", "Ethanol"];

export function m2Comparison(name, actual, expected, tolerance, source) {
  const available = finite(actual) && finite(expected);
  const residual = available ? actual - expected : null;
  const threshold = available ? tolerance.atol + tolerance.rtol * Math.max(Math.abs(actual), Math.abs(expected)) : null;
  return { name, status: !available ? "UNAVAILABLE" : Math.abs(residual) <= threshold ? "PASS" : "FAIL",
    actual: finite(actual) ? actual : null, expected: finite(expected) ? expected : null,
    residual, threshold, atol: tolerance.atol, rtol: tolerance.rtol, source };
}
function exact(name, actual, expected, source) {
  return { name, status: actual === undefined ? "UNAVAILABLE" : actual === expected ? "PASS" : "FAIL",
    actual: actual ?? null, expected, source };
}
function range(name, actual, min, max, source) {
  return { name, status: !finite(actual) ? "UNAVAILABLE" : actual >= min && actual <= max ? "PASS" : "FAIL",
    actual: finite(actual) ? actual : null, expectedRange: [min, max], source };
}
const massComponent = (stream, name) => stream?.composition?.[name]?.massFlowKgPerS;
function energyFlow(stream) {
  if (!finite(stream?.massFlowKgPerS)) return null;
  if (Math.abs(stream.massFlowKgPerS) <= 1e-12) return 0;
  return finite(stream.enthalpyKJPerKg) ? stream.massFlowKgPerS * stream.enthalpyKJPerKg : null;
}
function sum(...values) { return values.every(finite) ? values.reduce((a, b) => a + b, 0) : null; }

export function checkM2InputReadback(model, engineResult) {
  const readback = engineResult?.inputReadback ?? {};
  const checks = [];
  for (const [index, key] of ["feedA", "feedB"].entries()) {
    const feed = readback[key] ?? {};
    const spec = model.feeds[index];
    checks.push(m2Comparison(`${key}.temperatureK`, feed.temperatureK, spec.temperatureK, M2_TOLERANCES.temperatureK, "DWSIM feed object before solve"));
    checks.push(m2Comparison(`${key}.pressurePa`, feed.pressurePa, spec.pressurePa, M2_TOLERANCES.pressurePa, "DWSIM feed object before solve"));
    checks.push(m2Comparison(`${key}.massFlowKgPerS`, feed.massFlowKgPerS, spec.massFlowKgPerS, M2_TOLERANCES.massFlowKgPerS, "DWSIM feed object before solve"));
    checks.push(exact(`${key}.propertyPackage`, feed.propertyPackage, "NRTL", "DWSIM feed property-package object"));
    for (const name of componentNames) {
      checks.push(m2Comparison(`${key}.${name}.massFraction`, feed.composition?.[name]?.massFraction,
        spec.composition.components[name], M2_TOLERANCES.massFraction, "DWSIM feed compound readback before solve"));
      checks.push(m2Comparison(`${key}.${name}.massFlowKgPerS`, massComponent(feed, name),
        spec.massFlowKgPerS * spec.composition.components[name], M2_TOLERANCES.massFlowKgPerS, "DWSIM feed compound readback before solve"));
    }
  }
  checks.push(exact("mixer.pressureBehavior", readback.mixer?.pressureBehavior, "Minimum", "DWSIM Mixer object"));
  checks.push(exact("heater.mode", readback.heater?.mode, "OutletTemperature", "DWSIM Heater object"));
  checks.push(m2Comparison("heater.outletTemperatureK", readback.heater?.outletTemperatureK, model.heater.outletTemperatureK,
    M2_TOLERANCES.temperatureK, "DWSIM Heater object before solve"));
  checks.push(m2Comparison("heater.pressureDropPa", readback.heater?.pressureDropPa, model.heater.pressureDropPa,
    M2_TOLERANCES.pressurePa, "DWSIM Heater object before solve"));
  checks.push(exact("separator.mode", readback.separator?.mode, "Legacy", "DWSIM Vessel object"));
  checks.push(exact("separator.pressureBehavior", readback.separator?.pressureBehavior, "Minimum", "DWSIM Vessel object"));
  checks.push(exact("separator.overrideTemperature", readback.separator?.overrideTemperature, false, "DWSIM Vessel object"));
  checks.push(exact("separator.overridePressure", readback.separator?.overridePressure, false, "DWSIM Vessel object"));
  checks.push(m2Comparison("separator.heatDutyKW", readback.separator?.heatDutyKW, model.separator.heatDutyKW,
    M2_TOLERANCES.heatDutyKW, "DWSIM Vessel object before solve"));
  checks.push(exact("thermo.propertyMethod", readback.thermo?.propertyMethod, "nrtl", "DWSIM property package"));
  const actualNrtl = readback.thermo?.nrtl ?? {};
  const expectedNrtl = model.thermo.nrtl;
  checks.push(exact("thermo.nrtl.compound1", actualNrtl.compound1, expectedNrtl.compound1, "DWSIM NRTL interaction"));
  checks.push(exact("thermo.nrtl.compound2", actualNrtl.compound2, expectedNrtl.compound2, "DWSIM NRTL interaction"));
  for (const key of ["A12", "A21", "B12", "B21", "C12", "C21", "alpha12"])
    checks.push(m2Comparison(`thermo.nrtl.${key}`, actualNrtl[key.toLowerCase()], expectedNrtl[key], M2_TOLERANCES.thermoParameter, "DWSIM NRTL interaction readback"));
  return checks;
}

function zeroPhaseChecks(key, stream) {
  const checks = [];
  if (!finite(stream?.massFlowKgPerS) || stream.massFlowKgPerS > 1e-12) return checks;
  for (const component of componentNames) {
    checks.push(exact(`${key}.${component}.massFraction.undefined`, stream.composition?.[component]?.massFraction, null,
      "Zero-flow outlet has undefined component fractions"));
    checks.push(exact(`${key}.${component}.moleFraction.undefined`, stream.composition?.[component]?.moleFraction, null,
      "Zero-flow outlet has undefined component fractions"));
  }
  return checks;
}

/** Mass, each component, energy and phase checks use DWSIM solved objects. */
export function checkM2SolvedCase(model, engineResult) {
  const r = engineResult?.readback ?? {};
  const checks = [];
  for (const key of ["feedA", "feedB", "mixed", "heated", "vapor", "liquid"])
    checks.push(exact(`${key}.propertyPackage`, r[key]?.propertyPackage, "NRTL", "DWSIM solved material stream"));
  for (const key of ["mixer", "heater", "separator"])
    checks.push(exact(`${key}.calculated`, r[key]?.calculated, true, "DWSIM unit calculated flag"));
  const mf = M2_TOLERANCES.massFlowKgPerS;
  const ef = M2_TOLERANCES.energyFlowKW;
  checks.push(m2Comparison("mixer.totalMass.kgPerS", r.mixed?.massFlowKgPerS,
    sum(r.feedA?.massFlowKgPerS, r.feedB?.massFlowKgPerS), mf, "DWSIM stream mass balance"));
  checks.push(m2Comparison("heater.totalMass.kgPerS", r.heated?.massFlowKgPerS, r.mixed?.massFlowKgPerS, mf, "DWSIM stream mass balance"));
  checks.push(m2Comparison("separator.totalMass.kgPerS", sum(r.vapor?.massFlowKgPerS, r.liquid?.massFlowKgPerS),
    r.heated?.massFlowKgPerS, mf, "DWSIM Vessel split mass balance"));
  for (const name of componentNames) {
    checks.push(m2Comparison(`mixer.${name}.kgPerS`, massComponent(r.mixed, name),
      sum(massComponent(r.feedA, name), massComponent(r.feedB, name)), mf, "DWSIM component mass balance"));
    checks.push(m2Comparison(`heater.${name}.kgPerS`, massComponent(r.heated, name), massComponent(r.mixed, name), mf,
      "DWSIM component mass balance"));
    checks.push(m2Comparison(`separator.${name}.kgPerS`, sum(massComponent(r.vapor, name), massComponent(r.liquid, name)),
      massComponent(r.heated, name), mf, "DWSIM Vessel component mass balance"));
  }
  checks.push(m2Comparison("mixer.energy.kW", energyFlow(r.mixed), sum(energyFlow(r.feedA), energyFlow(r.feedB)), ef,
    "DWSIM stream enthalpy × mass flow; no mixer heat input"));
  checks.push(m2Comparison("heater.energy.kW", energyFlow(r.heated), sum(energyFlow(r.mixed), r.heater?.heatDutyKW), ef,
    "DWSIM stream enthalpy × mass flow plus Heater duty"));
  checks.push(m2Comparison("separator.energy.kW", sum(energyFlow(r.vapor), energyFlow(r.liquid)), energyFlow(r.heated), ef,
    "DWSIM stream enthalpy × mass flow; adiabatic Vessel"));
  checks.push(m2Comparison("heated.temperatureK", r.heated?.temperatureK, model.heater.outletTemperatureK,
    M2_TOLERANCES.temperatureK, "DWSIM heated stream"));
  checks.push(m2Comparison("heated.pressurePa", r.heated?.pressurePa,
    finite(r.mixed?.pressurePa) ? r.mixed.pressurePa - model.heater.pressureDropPa : null,
    M2_TOLERANCES.pressurePa, "DWSIM mixed and heated stream"));
  checks.push(m2Comparison("mixed.pressurePa", r.mixed?.pressurePa,
    Math.min(...model.feeds.map((feed) => feed.pressurePa)), M2_TOLERANCES.pressurePa, "DWSIM Mixer minimum-inlet pressure rule"));
  checks.push(m2Comparison("vapor.pressurePa", r.vapor?.pressurePa, r.heated?.pressurePa,
    M2_TOLERANCES.pressurePa, "DWSIM Vessel vapor outlet"));
  checks.push(m2Comparison("liquid.pressurePa", r.liquid?.pressurePa, r.heated?.pressurePa,
    M2_TOLERANCES.pressurePa, "DWSIM Vessel liquid outlet"));
  checks.push(range("heated.vaporMoleFraction", r.heated?.vaporMoleFraction, 0, 1, "DWSIM equilibrium phase state"));
  for (const key of ["vapor", "liquid"]) {
    checks.push(range(`${key}.massFlowKgPerS`, r[key]?.massFlowKgPerS, 0, Number.MAX_VALUE, "DWSIM Vessel outlet"));
    checks.push(...zeroPhaseChecks(key, r[key]));
  }
  const v = r.vapor?.massFlowKgPerS, l = r.liquid?.massFlowKgPerS;
  const phaseRegime = finite(v) && finite(l) ? v > 1e-12 && l > 1e-12 ? "two_phase" : v > 1e-12 ? "vapor_only" : l > 1e-12 ? "liquid_only" : "no_product" : "unknown";
  checks.push(exact("separator.phaseRegime.valid", phaseRegime === "no_product" || phaseRegime === "unknown" ? null : true,
    true, "Observed DWSIM outlet mass flows"));
  return { checks, phaseRegime,
    residuals: Object.fromEntries(checks.filter((item) => item.name.includes(".kgPerS") || item.name.includes(".kW"))
      .map((item) => [item.name, { value: item.residual ?? null, threshold: item.threshold ?? null, status: item.status }])) };
}

export function checkM2Reopened(first, reopened) {
  const checks = [exact("nativeCase.reopen", reopened?.ok, true, "DWSIM native save/load/re-solve")];
  if (!reopened?.ok) return checks;
  const r = reopened.readback ?? {};
  for (const key of ["feedA", "feedB", "mixed", "heated", "vapor", "liquid"]) {
    checks.push(m2Comparison(`nativeCase.${key}.massFlowKgPerS`, r[key]?.massFlowKgPerS, first?.[key]?.massFlowKgPerS,
      M2_TOLERANCES.massFlowKgPerS, "DWSIM reopened versus initial solve"));
    const absentPhase = (key === "vapor" || key === "liquid") && finite(r[key]?.massFlowKgPerS) && finite(first?.[key]?.massFlowKgPerS) &&
      Math.abs(r[key].massFlowKgPerS) <= 1e-12 && Math.abs(first[key].massFlowKgPerS) <= 1e-12;
    if (absentPhase) {
      checks.push({ name: `nativeCase.${key}.temperatureK`, status: "SKIPPED", actual: r[key]?.temperatureK ?? null,
        expected: first?.[key]?.temperatureK ?? null,
        reason: "Zero-flow absent phase has no physically defined outlet temperature; both mass flows were independently checked as zero.",
        source: "DWSIM reopened versus initial solve" });
      checks.push(...zeroPhaseChecks(`nativeCase.${key}`, r[key]));
    } else {
      checks.push(m2Comparison(`nativeCase.${key}.temperatureK`, r[key]?.temperatureK, first?.[key]?.temperatureK,
        M2_TOLERANCES.temperatureK, "DWSIM reopened versus initial solve"));
    }
    checks.push(m2Comparison(`nativeCase.${key}.pressurePa`, r[key]?.pressurePa, first?.[key]?.pressurePa,
      M2_TOLERANCES.pressurePa, "DWSIM reopened versus initial solve"));
  }
  checks.push(m2Comparison("nativeCase.heater.heatDutyKW", r.heater?.heatDutyKW, first?.heater?.heatDutyKW,
    M2_TOLERANCES.heatDutyKW, "DWSIM reopened versus initial solve"));
  for (const key of ["a12", "a21", "b12", "b21", "c12", "c21", "alpha12"])
    checks.push(m2Comparison(`nativeCase.thermo.nrtl.${key}`, r.thermo?.nrtl?.[key], first?.thermo?.nrtl?.[key],
      M2_TOLERANCES.thermoParameter, "DWSIM reopened NRTL interaction"));
  return checks;
}

export function summarizeM2Checks(checks) {
  const failed = checks.filter((entry) => entry.status === "FAIL").length;
  const unavailable = checks.filter((entry) => entry.status === "UNAVAILABLE").length;
  const skipped = checks.filter((entry) => entry.status === "SKIPPED").length;
  const passed = checks.filter((entry) => entry.status === "PASS").length;
  return { status: failed ? "FAIL" : unavailable ? "INCOMPLETE" : "PASS", passed,
    failed, unavailable, skipped, checks };
}
