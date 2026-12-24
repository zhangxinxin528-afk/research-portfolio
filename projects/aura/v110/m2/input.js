/** M2 uses the DWSIM official simple-flash sample as a documented source case.
 * Splitting its 1 kg/s, 50/50 mass feed into two pure 0.5 kg/s feeds is this
 * project's explicit derivation, not a claim that the upstream file has a mixer.
 */
const SAMPLE = "DWSIM upstream Tutorial 03 - Simple Flash Drum.dwxmz";
const DERIVED = "Project derivation of DWSIM Tutorial 03: split 1 kg/s 50/50 mass feed into two pure 0.5 kg/s feeds";
export const DEFAULT_M2_INPUT = Object.freeze({
  schemaVersion: 2,
  templateId: "dwsim-tutorial-03-derived",
  propertyMethod: "nrtl",
  propertyMethodSource: SAMPLE,
  thermo: {
    nrtl: { compound1: "Ethanol", compound2: "Water", A12: -57.9601, A21: 1241.7396, B12: 0, B21: 0, C12: 0, C21: 0, alpha12: 0.2937 },
    source: `${SAMPLE}, Water/Ethanol InteractionParameter XML`,
  },
  feeds: [
    {
      id: "feedA", composition: { basis: "mass_fraction", components: { Water: 1, Ethanol: 0 }, source: DERIVED },
      massFlow: { value: 0.5, unit: "kg/s", source: DERIVED },
      temperature: { value: 300, unit: "K", source: SAMPLE },
      pressure: { value: 101325, unit: "Pa_abs", source: SAMPLE },
    },
    {
      id: "feedB", composition: { basis: "mass_fraction", components: { Water: 0, Ethanol: 1 }, source: DERIVED },
      massFlow: { value: 0.5, unit: "kg/s", source: DERIVED },
      temperature: { value: 300, unit: "K", source: SAMPLE },
      pressure: { value: 101325, unit: "Pa_abs", source: SAMPLE },
    },
  ],
  mixer: { pressureBehavior: "minimum", source: "DWSIM upstream Tutorial 01 - Mixer Basics.dwxmz, PressureCalculation=Minimum" },
  heater: {
    mode: "outlet_temperature", outletTemperature: { value: 360, unit: "K", source: SAMPLE },
    pressureDrop: { value: 0, unit: "Pa", source: SAMPLE }, source: SAMPLE,
  },
  separator: { mode: "equilibrium", phaseCount: 2, heatDutyKW: 0,
    source: `${SAMPLE}, Vessel Legacy/Minimum inlet pressure; no temperature or pressure override; DeltaQ=0` },
});

const UNITS = {
  massFlow: { "kg/s": (v) => v, "kg/h": (v) => v / 3600 },
  temperature: { K: (v) => v, C: (v) => v + 273.15, "°C": (v) => v + 273.15 },
  pressure: { Pa_abs: (v) => v, kPa_abs: (v) => v * 1000, bar_abs: (v) => v * 100000 },
  pressureDrop: { Pa: (v) => v, kPa: (v) => v * 1000, bar: (v) => v * 100000 },
};
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const issue = (issues, path, code, message) => issues.push({ path, code, message });

export class M2InputError extends Error {
  constructor(issues) {
    super(`M2 input validation failed (${issues.length} issues).`);
    this.name = "M2InputError";
    this.code = "INVALID_M2_INPUT";
    this.issues = issues;
  }
}

function objectAt(value, path, issues) {
  if (!object(value)) { issue(issues, path, value === undefined ? "MISSING_FIELD" : "INVALID_TYPE", "An object is required."); return null; }
  return value;
}
function fields(value, allowed, path, issues) {
  if (!value) return;
  for (const key of Object.keys(value)) if (!allowed.includes(key)) issue(issues, `${path}.${key}`, "UNKNOWN_FIELD", "Field is not supported by M2.");
}
function sourceAt(value, path, issues) {
  if (typeof value !== "string" || !value.trim()) { issue(issues, path, "MISSING_SOURCE", "A nonempty source is required."); return null; }
  return value;
}
function enumAt(value, expected, path, issues) {
  if (value !== expected) issue(issues, path, "UNSUPPORTED_VALUE", `Expected ${expected}.`);
  return value === expected;
}
function quantityAt(raw, kind, path, issues) {
  const value = objectAt(raw, path, issues);
  if (!value) return null;
  fields(value, ["value", "unit", "source"], path, issues);
  if (typeof value.value !== "number" || !Number.isFinite(value.value)) issue(issues, `${path}.value`, "INVALID_NUMBER", "A finite numeric value is required.");
  if (typeof value.unit !== "string" || !own(UNITS[kind], value.unit)) issue(issues, `${path}.unit`, "UNSUPPORTED_UNIT", `Use one of: ${Object.keys(UNITS[kind]).join(", ")}.`);
  const source = sourceAt(value.source, `${path}.source`, issues);
  if (!Number.isFinite(value.value) || !own(UNITS[kind], value.unit) || !source) return null;
  const si = UNITS[kind][value.unit](value.value);
  if (!Number.isFinite(si)) { issue(issues, `${path}.value`, "OUT_OF_RANGE", "SI conversion overflowed."); return null; }
  return { si, display: { value: value.value, unit: value.unit }, source };
}
function compositionAt(raw, path, issues) {
  const value = objectAt(raw, path, issues);
  if (!value) return null;
  fields(value, ["basis", "components", "source"], path, issues);
  enumAt(value.basis, "mass_fraction", `${path}.basis`, issues);
  const components = objectAt(value.components, `${path}.components`, issues);
  if (components) fields(components, ["Water", "Ethanol"], `${path}.components`, issues);
  const source = sourceAt(value.source, `${path}.source`, issues);
  for (const name of ["Water", "Ethanol"]) {
    if (components && (!own(components, name) || typeof components[name] !== "number" || !Number.isFinite(components[name]) || components[name] < 0 || components[name] > 1))
      issue(issues, `${path}.components.${name}`, "INVALID_FRACTION", "Mass fraction must be finite and in [0, 1].");
  }
  if (components && Number.isFinite(components.Water) && Number.isFinite(components.Ethanol) && Math.abs(components.Water + components.Ethanol - 1) > 1e-10)
    issue(issues, `${path}.components`, "FRACTION_SUM", "Mass fractions must sum to 1 within 1e-10; no automatic normalization is performed.");
  if (value.basis !== "mass_fraction" || !components || !source ||
      !["Water", "Ethanol"].every((name) => Number.isFinite(components[name]) && components[name] >= 0 && components[name] <= 1) ||
      Math.abs(components.Water + components.Ethanol - 1) > 1e-10) return null;
  return { components: { Water: components.Water, Ethanol: components.Ethanol }, source };
}

/** Validation supplies no fallback values; display and provenance stay separate. */
export function validateAndNormalizeM2Input(raw) {
  const issues = [];
  const root = objectAt(raw, "input", issues);
  if (!root) return { ok: false, issues };
  fields(root, ["schemaVersion", "templateId", "propertyMethod", "propertyMethodSource", "thermo", "feeds", "mixer", "heater", "separator"], "input", issues);
  enumAt(root.schemaVersion, 2, "schemaVersion", issues);
  enumAt(root.templateId, "dwsim-tutorial-03-derived", "templateId", issues);
  enumAt(root.propertyMethod, "nrtl", "propertyMethod", issues);
  const methodSource = sourceAt(root.propertyMethodSource, "propertyMethodSource", issues);

  const thermo = objectAt(root.thermo, "thermo", issues);
  fields(thermo, ["nrtl", "source"], "thermo", issues);
  const nrtl = thermo ? objectAt(thermo.nrtl, "thermo.nrtl", issues) : null;
  fields(nrtl, ["compound1", "compound2", "A12", "A21", "B12", "B21", "C12", "C21", "alpha12"], "thermo.nrtl", issues);
  if (nrtl) {
    enumAt(nrtl.compound1, "Ethanol", "thermo.nrtl.compound1", issues);
    enumAt(nrtl.compound2, "Water", "thermo.nrtl.compound2", issues);
    for (const name of ["A12", "A21", "B12", "B21", "C12", "C21", "alpha12"])
      if (typeof nrtl[name] !== "number" || !Number.isFinite(nrtl[name])) issue(issues, `thermo.nrtl.${name}`, "INVALID_NUMBER", "A finite coefficient is required.");
    if (Number.isFinite(nrtl.alpha12) && (nrtl.alpha12 <= 0 || nrtl.alpha12 >= 1)) issue(issues, "thermo.nrtl.alpha12", "OUT_OF_RANGE", "NRTL alpha12 must lie between 0 and 1.");
  }
  const thermoSource = thermo ? sourceAt(thermo.source, "thermo.source", issues) : null;

  if (!Array.isArray(root.feeds) || root.feeds.length !== 2) issue(issues, "feeds", "FEED_COUNT", "Exactly two feed specifications are required.");
  const feeds = [];
  const feedDisplay = [];
  const feedProvenance = [];
  if (Array.isArray(root.feeds)) for (let index = 0; index < root.feeds.length; index++) {
    const path = `feeds[${index}]`;
    const feed = objectAt(root.feeds[index], path, issues);
    if (!feed) continue;
    fields(feed, ["id", "composition", "massFlow", "temperature", "pressure"], path, issues);
    enumAt(feed.id, index === 0 ? "feedA" : "feedB", `${path}.id`, issues);
    const composition = compositionAt(feed.composition, `${path}.composition`, issues);
    const massFlow = quantityAt(feed.massFlow, "massFlow", `${path}.massFlow`, issues);
    const temperature = quantityAt(feed.temperature, "temperature", `${path}.temperature`, issues);
    const pressure = quantityAt(feed.pressure, "pressure", `${path}.pressure`, issues);
    if (massFlow && massFlow.si <= 0) issue(issues, `${path}.massFlow.value`, "OUT_OF_RANGE", "Mass flow must be positive.");
    if (temperature && temperature.si <= 0) issue(issues, `${path}.temperature.value`, "OUT_OF_RANGE", "Absolute temperature must be positive.");
    if (pressure && pressure.si <= 0) issue(issues, `${path}.pressure.value`, "OUT_OF_RANGE", "Absolute pressure must be positive.");
    if (composition && massFlow && temperature && pressure) {
      feeds.push({ temperatureK: temperature.si, pressurePa: pressure.si, massFlowKgPerS: massFlow.si,
        composition: { basis: "mass_fraction", components: composition.components } });
      feedDisplay.push({ composition: { basis: "mass_fraction", components: composition.components }, massFlow: massFlow.display, temperature: temperature.display, pressure: pressure.display });
      feedProvenance.push({ composition: composition.source, massFlow: massFlow.source, temperature: temperature.source, pressure: pressure.source });
    }
  }

  const mixer = objectAt(root.mixer, "mixer", issues);
  fields(mixer, ["pressureBehavior", "source"], "mixer", issues);
  if (mixer) enumAt(mixer.pressureBehavior, "minimum", "mixer.pressureBehavior", issues);
  const mixerSource = mixer ? sourceAt(mixer.source, "mixer.source", issues) : null;
  const heater = objectAt(root.heater, "heater", issues);
  fields(heater, ["mode", "outletTemperature", "pressureDrop", "source"], "heater", issues);
  if (heater) enumAt(heater.mode, "outlet_temperature", "heater.mode", issues);
  const heaterSource = heater ? sourceAt(heater.source, "heater.source", issues) : null;
  const target = heater ? quantityAt(heater.outletTemperature, "temperature", "heater.outletTemperature", issues) : null;
  const drop = heater ? quantityAt(heater.pressureDrop, "pressureDrop", "heater.pressureDrop", issues) : null;
  if (target && target.si <= 0) issue(issues, "heater.outletTemperature.value", "OUT_OF_RANGE", "Absolute target temperature must be positive.");
  if (drop && drop.si < 0) issue(issues, "heater.pressureDrop.value", "OUT_OF_RANGE", "Pressure drop cannot be negative.");
  if (drop && feeds.length === 2 && drop.si >= Math.min(...feeds.map((feed) => feed.pressurePa)))
    issue(issues, "heater.pressureDrop.value", "OUT_OF_RANGE", "Pressure drop must be below both feed pressures.");
  const separator = objectAt(root.separator, "separator", issues);
  fields(separator, ["mode", "phaseCount", "heatDutyKW", "source"], "separator", issues);
  if (separator) { enumAt(separator.mode, "equilibrium", "separator.mode", issues); enumAt(separator.phaseCount, 2, "separator.phaseCount", issues); enumAt(separator.heatDutyKW, 0, "separator.heatDutyKW", issues); }
  const separatorSource = separator ? sourceAt(separator.source, "separator.source", issues) : null;

  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    model: { schemaVersion: 2, propertyMethod: "nrtl", thermo: { nrtl: { ...nrtl } }, feeds,
      mixer: { pressureBehavior: "minimum" },
      heater: { mode: "outlet_temperature", outletTemperatureK: target.si, pressureDropPa: drop.si },
      separator: { mode: "equilibrium", phaseCount: 2, heatDutyKW: 0 } },
    display: { feeds: feedDisplay, heater: { outletTemperature: target.display, pressureDrop: drop.display } },
    provenance: { propertyMethod: methodSource, thermo: thermoSource, feeds: feedProvenance,
      mixer: mixerSource, heater: { mode: heaterSource, outletTemperature: target.source, pressureDrop: drop.source }, separator: separatorSource },
  };
}

export function normalizeM2Input(raw) {
  const result = validateAndNormalizeM2Input(raw);
  if (!result.ok) throw new M2InputError(result.issues);
  return result;
}
