import { inspectPrPair } from '../catalog/native-pr-bank.js';

export const PR_FIELDS = Object.freeze(['compound1', 'compound2', 'kij', 'source', 'temperatureRangeK']);
export const prPairKey = (first, second) => JSON.stringify([first, second].sort());
const finite = value => typeof value === 'number' && Number.isFinite(value);

export function validatePrPairs(compounds, pairs) {
  const issues = [], keys = new Set();
  const add = (path, code, message, fatal = false) => issues.push({ path, code, message, ...(fatal ? { fatal } : {}) });
  if (!Array.isArray(pairs)) return [{ path: 'thermo.prPairs', code: 'PR_PAIRS', message: 'Provide an array of symmetric PR parameter records.' }];
  for (const [index, pair] of pairs.entries()) {
    const path = `thermo.prPairs[${index}]`;
    if (!pair || typeof pair !== 'object' || Array.isArray(pair)) {
      add(path, 'INVALID_OBJECT', 'Provide one complete PR parameter object.', true); continue;
    }
    for (const field of Object.keys(pair)) if (!PR_FIELDS.includes(field))
      add(`${path}.${field}`, 'UNKNOWN_FIELD', `PR parameter field "${field}" is unsupported.`, true);
    const key = prPairKey(pair.compound1, pair.compound2);
    if (!compounds.includes(pair.compound1) || !compounds.includes(pair.compound2) || pair.compound1 === pair.compound2 || keys.has(key))
      add(path, 'PR_PAIR', 'Use two distinct selected compounds and one symmetric record per pair.');
    keys.add(key);
    if (!finite(pair.kij)) add(`${path}.kij`, 'PR_COEFFICIENT', 'Enter a finite dimensionless constant kij.');
    if (typeof pair.source !== 'string' || !pair.source.trim()) add(`${path}.source`, 'MISSING_SOURCE', 'State the source of this PR parameter.');
    const range = pair.temperatureRangeK;
    if (!Array.isArray(range) || range.length !== 2 || !range.every(finite) || range[0] <= 0 || range[1] <= range[0])
      add(`${path}.temperatureRangeK`, 'PR_TEMPERATURE_RANGE', 'Declare a positive, increasing temperature range [minimum K, maximum K].');
  }
  return issues;
}

export function normalizePrPairs(pairs) {
  return pairs.map(pair => {
    const [compound1, compound2] = [pair.compound1, pair.compound2].sort();
    return { ...structuredClone(pair), compound1, compound2 };
  })
    .sort((a, b) => prPairKey(a.compound1, a.compound2).localeCompare(prPairKey(b.compound1, b.compound2)));
}

export function inspectProjectPrPair(first, second, pairs = []) {
  const native = inspectPrPair(first, second);
  const supplied = pairs.find(pair => pair && prPairKey(pair.compound1, pair.compound2) === prPairKey(first, second));
  if (!supplied) return native;
  const complete = validatePrPairs([first, second], [supplied]).length === 0;
  return { ...native, compounds: [first, second], kij: supplied.kij, reverseKij: supplied.kij,
    source: supplied.source, temperatureValidityK: structuredClone(supplied.temperatureRangeK),
    parameterOrigin: 'user-declared', nativeStatus: 'explicit-user-parameter', asymmetric: complete ? false : native.asymmetric,
    complete, underlyingNative: native };
}

export function prSpecifiedTemperatureIssues(project) {
  const issues = [];
  const pairs = project.thermo?.prPairs;
  if (!Array.isArray(pairs)) return issues;
  for (const pair of pairs) {
    const range = pair.temperatureRangeK;
    if (!Array.isArray(range) || range.length !== 2 || !range.every(finite)) continue;
    for (const unit of project.units) {
      const spec = unit.spec;
      const points = [['temperatureK', spec.temperatureK], ['outletTemperatureK', spec.outletTemperatureK],
        ['hotOutletTemperatureK', spec.hotOutletTemperatureK], ['initial.temperatureK', spec.initial?.temperatureK]];
      for (const [field, temperature] of points) if (finite(temperature) && (temperature < range[0] || temperature > range[1]))
        issues.push({ path: `units.${unit.id}.spec.${field}`, unitId: unit.id, code: 'PR_TEMPERATURE_DOMAIN',
          message: `${pair.compound1} / ${pair.compound2} kij is declared for ${range[0]}–${range[1]} K; specified temperature is ${temperature} K. Review its source and range.` });
    }
  }
  return issues;
}
