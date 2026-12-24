// Independent implementation of Peng & Robinson (1976), doi:10.1021/i160057a011.
// Constants and binary parameters pinned to DWSIM 10.2.9 / ChemSep.
// Scope: methane / ethane / propane, vapor–liquid equilibrium only.
export const compounds = {
  Methane: { tc: 190.56, pc: 4599000, omega: .011, mw: 16.04246, cp: [33151.9, -1220.001, 12.0907, -.000384791, 9.896403e-8] },
  Ethane: { tc: 305.32, pc: 4872000, omega: .099, mw: 30.06904, cp: [35666.22, -616.5198, 11.69914, .000444525, -1.541942e-7] },
  Propane: { tc: 369.83, pc: 4248000, omega: .152, mw: 44.09562, cp: [37840.4, -445.5789, 11.83871, .000653764, -2.200137e-7] },
};
const kij = [[0, -.0033, .0119], [-.0033, 0, .0011], [.0119, .0011, 0]];
const names = Object.keys(compounds), R = 8.314, root2 = Math.SQRT2;
const sum = values => values.reduce((a, b) => a + b, 0);
const normalized = values => { const total = sum(values); return values.map(v => v / total); };
const composition = values => Object.fromEntries(names.map((id, i) => [id, values[i]]));

// All real roots of a monic cubic. PR physical roots must satisfy Z > B.
export function cubicRoots(a, b, c) {
  const p = b - a * a / 3, q = 2 * a ** 3 / 27 - a * b / 3 + c;
  const d = q * q / 4 + p ** 3 / 27;
  if (d >= 0) return [Math.cbrt(-q / 2 + Math.sqrt(d)) + Math.cbrt(-q / 2 - Math.sqrt(d)) - a / 3];
  const angle = Math.acos(Math.max(-1, Math.min(1, 3 * q / (2 * p) * Math.sqrt(-3 / p)))) / 3;
  return [0, 1, 2].map(i => 2 * Math.sqrt(-p / 3) * Math.cos(angle - 2 * Math.PI * i / 3) - a / 3).sort((x, y) => x - y);
}

function parameters(temperature) {
  const a = [], b = [], da = [];
  for (const id of names) {
    const c = compounds[id], k = .37464 + 1.54226 * c.omega - .26992 * c.omega ** 2;
    const factor = 1 + k * (1 - Math.sqrt(temperature / c.tc));
    const a0 = .45724 * R ** 2 * c.tc ** 2 / c.pc;
    a.push(a0 * factor ** 2); da.push(-a0 * factor * k / Math.sqrt(temperature * c.tc));
    b.push(.0778 * R * c.tc / c.pc);
  }
  const pairs = a.map((ai, i) => a.map((aj, j) => Math.sqrt(ai * aj) * (1 - kij[i][j])));
  const derivatives = pairs.map((row, i) => row.map((value, j) => value * .5 * (da[i] / a[i] + da[j] / a[j])));
  return { a, b, pairs, derivatives };
}

function phase(temperature, pressure, fractions, state, params) {
  const am = sum(fractions.map((xi, i) => xi * sum(fractions.map((xj, j) => xj * params.pairs[i][j]))));
  const bm = sum(fractions.map((xi, i) => xi * params.b[i]));
  const derivative = sum(fractions.map((xi, i) => xi * sum(fractions.map((xj, j) => xj * params.derivatives[i][j]))));
  const A = am * pressure / (R * temperature) ** 2, B = bm * pressure / (R * temperature);
  const roots = cubicRoots(B - 1, A - 3 * B ** 2 - 2 * B, -A * B + B ** 2 + B ** 3).filter(z => z > B);
  const evaluate = z => {
    const log = Math.log((z + (1 + root2) * B) / (z + (1 - root2) * B));
    const logPhi = fractions.map((_, i) => params.b[i] / bm * (z - 1) - Math.log(z - B)
      - A / (2 * root2 * B) * (2 * sum(fractions.map((xj, j) => xj * params.pairs[i][j])) / am - params.b[i] / bm) * log);
    return { z, logPhi, departureJPerMol: R * temperature * (z - 1) + (temperature * derivative - am) / (2 * root2 * bm) * log };
  };
  if (state === 'stable') return roots.map(evaluate).sort((a, b) => sum(fractions.map((x, i) => x * (a.logPhi[i] - b.logPhi[i]))))[0];
  return evaluate(state === 'liquid' ? roots[0] : roots.at(-1));
}

function vaporFraction(z, k) {
  const rr = beta => sum(z.map((zi, i) => zi * (k[i] - 1) / (1 + beta * (k[i] - 1))));
  if (rr(0) <= 0) return 0;
  if (rr(1) >= 0) return 1;
  let low = 0, high = 1;
  for (let i = 0; i < 60; i++) { const middle = (low + high) / 2; if (rr(middle) > 0) low = middle; else high = middle; }
  return (low + high) / 2;
}

// Tangent-plane stability trials prevent treating a collapsed K=1 solution as a split.
function stability(temperature, pressure, z, initial, state, params) {
  const reference = phase(temperature, pressure, z, 'stable', params).logPhi;
  let w = normalized(initial), total = 1;
  for (let i = 0; i < 100; i++) {
    const phi = phase(temperature, pressure, w, state, params).logPhi;
    const trial = z.map((zi, j) => zi * Math.exp(reference[j] - phi[j]));
    total = sum(trial);
    const next = normalized(trial), change = Math.max(...next.map((v, j) => Math.abs(v - w[j])));
    w = next;
    if (change < 1e-10) return { unstable: total > 1 + 1e-8, w };
  }
  throw new Error('Phase stability trial did not converge.');
}

function idealEnthalpy(temperature, fractions) {
  const steps = 64, delta = (temperature - 298.15) / steps;
  const cp = t => sum(fractions.map((x, i) => {
    const [a, b, c, d, e] = compounds[names[i]].cp;
    return x * (a + Math.exp(b / t + c + d * t + e * t ** 2)) / 1000;
  }));
  let integral = cp(298.15) + cp(temperature);
  for (let i = 1; i < steps; i++) integral += (i % 2 ? 4 : 2) * cp(298.15 + i * delta);
  return integral * delta / 3;
}

function phaseProperties(temperature, pressure, fractions, state, params) {
  const value = phase(temperature, pressure, fractions, state, params);
  const mw = sum(fractions.map((x, i) => x * compounds[names[i]].mw));
  return { moleFractions: composition(fractions), molecularWeightKgPerKmol: mw, compressibility: value.z,
    densityKgPerM3: pressure * mw / (1000 * value.z * R * temperature),
    enthalpyKJPerKg: (idealEnthalpy(temperature, fractions) + value.departureJPerMol) / mw };
}

export function flashPT({ temperatureK: temperature, pressurePa: pressure, moleFractions }) {
  if (!Number.isFinite(temperature) || temperature < 180 || temperature > 420 || !Number.isFinite(pressure) || pressure < 10000 || pressure > 5000000)
    throw new Error('Browser PR scope: 180–420 K, 0.1–50 bar absolute.');
  if (Object.keys(moleFractions).some(id => !compounds[id])) throw new Error('Browser PR supports methane, ethane and propane only.');
  const z = names.map(id => moleFractions[id] ?? 0);
  if (z.some(v => !Number.isFinite(v) || v < 0) || Math.abs(sum(z) - 1) > 1e-8) throw new Error('Mole fractions must be nonnegative and sum to one.');
  const params = parameters(temperature);
  let k = names.map(id => { const c = compounds[id]; return c.pc / pressure * Math.exp(5.373 * (1 + c.omega) * (1 - c.tc / temperature)); });
  const vaporTrial = stability(temperature, pressure, z, z.map((v, i) => v * k[i]), 'vapor', params);
  const liquidTrial = stability(temperature, pressure, z, z.map((v, i) => v / k[i]), 'liquid', params);
  if (!vaporTrial.unstable && !liquidTrial.unstable) {
    const stable = phase(temperature, pressure, z, 'stable', params);
    const beta = stable.z > .5 ? 1 : 0;
    const properties = phaseProperties(temperature, pressure, z, beta ? 'vapor' : 'liquid', params);
    return { temperatureK: temperature, pressurePa: pressure, vaporMoleFraction: beta,
      liquidMoleFractions: beta ? null : composition(z), vaporMoleFractions: beta ? composition(z) : null,
      liquid: beta ? null : properties, vapor: beta ? properties : null,
      enthalpyKJPerKg: properties.enthalpyKJPerKg, equilibriumResidual: 0, iterations: 0, phaseState: beta ? 'vapor' : 'liquid' };
  }
  let beta, x, y, residual;
  for (let iteration = 1; iteration <= 250; iteration++) {
    beta = vaporFraction(z, k);
    x = normalized(z.map((zi, i) => zi / (1 + beta * (k[i] - 1))));
    y = normalized(x.map((xi, i) => xi * k[i]));
    const liquid = phase(temperature, pressure, x, 'liquid', params), vapor = phase(temperature, pressure, y, 'vapor', params);
    const next = liquid.logPhi.map((v, i) => v - vapor.logPhi[i]);
    residual = Math.max(...next.map((v, i) => z[i] ? Math.abs(v - Math.log(k[i])) : 0));
    if (residual < 1e-9 && beta > 0 && beta < 1) {
      const l = phaseProperties(temperature, pressure, x, 'liquid', params), v = phaseProperties(temperature, pressure, y, 'vapor', params);
      const mw = sum(z.map((zi, i) => zi * compounds[names[i]].mw));
      return { temperatureK: temperature, pressurePa: pressure, vaporMoleFraction: beta, liquidMoleFractions: composition(x), vaporMoleFractions: composition(y),
        liquid: l, vapor: v, enthalpyKJPerKg: ((1 - beta) * l.molecularWeightKgPerKmol * l.enthalpyKJPerKg + beta * v.molecularWeightKgPerKmol * v.enthalpyKJPerKg) / mw,
        equilibriumResidual: residual, iterations: iteration, phaseState: 'two-phase' };
    }
    k = next.map((v, i) => Math.exp(.5 * v + .5 * Math.log(k[i])));
  }
  throw new Error('PR flash did not converge; no result has been accepted.');
}

export function flashPH({ pressurePa, enthalpyKJPerKg, moleFractions }) {
  let low = 180, high = 420;
  const at = temperatureK => flashPT({ temperatureK, pressurePa, moleFractions });
  if (at(low).enthalpyKJPerKg > enthalpyKJPerKg || at(high).enthalpyKJPerKg < enthalpyKJPerKg)
    throw new Error('Enthalpy target is outside the browser temperature range.');
  for (let iteration = 0; iteration < 60; iteration++) {
    const middle = (low + high) / 2, value = at(middle);
    if (Math.abs(value.enthalpyKJPerKg - enthalpyKJPerKg) < 1e-7) return value;
    if (value.enthalpyKJPerKg < enthalpyKJPerKg) low = middle; else high = middle;
  }
  throw new Error('PH flash did not converge.');
}
