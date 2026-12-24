import { makePhaseStream, streamTotals } from './streams.js';
import { filterSlurry, dryCake, componentMassResidual } from './solids.js';

export function makePhreeqcStream(result, basisTimeS) {
  if (!(basisTimeS > 0) || !Number.isFinite(basisTimeS)) throw new Error('Specify a positive batch-to-flow basis time in seconds.');
  const weights = result.atomicWeightsKgPerMol;
  const mass = elements => Object.entries(elements).reduce((sum, [id, count]) => sum + weights[id] * count, 0);
  const source = { database: result.sources.database, sha256: result.sources.sha256 };
  const species = [{ id: 'H2O', phase: 'solvent', charge: 0, elements: { H: 2, O: 1 },
    molarMassKgPerMol: mass({ H: 2, O: 1 }), molarMassSource: source },
    ...result.species.map(item => ({ id: item.id, phase: 'aqueous', charge: item.charge, elements: item.elements,
      molarMassKgPerMol: mass(item.elements), molarMassSource: source })),
    ...result.phases.map(item => ({ id: item.name, phase: 'solid', charge: 0, elements: item.elements,
      molarMassKgPerMol: mass(item.elements), molarMassSource: source }))];
  const chemistry = { species };
  const stream = makePhaseStream(chemistry, { id: 'aqueous-outlet', temperatureK: result.temperatureK, pressurePa: result.pressurePa,
    waterKgPerS: result.waterKg / basisTimeS,
    aqueousMolPerS: Object.fromEntries(result.species.map(item => [item.id, item.amountMol / basisTimeS])),
    solidMolPerS: Object.fromEntries(result.phases.map(item => [item.name, item.amountMol / basisTimeS])) });
  stream.properties.aqueousDensityKgPerM3 = { status: 'CALCULATED', value: result.densityKgPerM3, source: result.sources };
  return { chemistry, stream, totals: streamTotals(chemistry, stream), basisTimeS,
    scope: 'Explicit batch inventory divided by the specified flow-basis time. Aqueous density is calculated; slurry bulk density and thermal properties are unavailable.' };
}

export function calculatePhreeqcTrain(result, request) {
  const ledger = makePhreeqcStream(result, request.basisTimeS), inlet = ledger.stream;
  const slurry = { liquidKgPerH: { H2O: inlet.solvent.massFlowKgPerS * 3600,
    ...Object.fromEntries(Object.entries(inlet.phases.aqueous.massFlowKgPerS).map(([id, amount]) => [id, amount * 3600])) },
    suspendedSolidKgPerH: Object.fromEntries(Object.entries(inlet.phases.solid.massFlowKgPerS).map(([id, amount]) => [id, amount * 3600])) };
  const filter = request.filter ? filterSlurry({ ...request.filter, ...slurry }) : null;
  const dryer = request.dryer ? dryCake({ ...request.dryer, cake: filter?.cake ?? slurry, waterId: 'H2O' }) : null;
  const aqueousMass = inlet.solvent.massFlowKgPerS + Object.values(inlet.phases.aqueous.massFlowKgPerS).reduce((sum, amount) => sum + amount, 0);
  const nativeMass = result.densityKgPerM3 * result.volumeM3 / request.basisTimeS;
  const massBound = 1e-10 * Math.max(1, nativeMass);
  const checks = [{ name: 'Aqueous stream · native density × volume mass flow', actual: aqueousMass, expected: nativeMass, bound: massBound,
    pass: Number.isFinite(aqueousMass) && Number.isFinite(nativeMass) && Math.abs(aqueousMass - nativeMass) <= massBound }];
  const check = (name, input, outputs) => {
    for (const [id, residual] of Object.entries(componentMassResidual(input, outputs))) {
      const bound = 1e-10 * Math.max(1, (input.liquidKgPerH[id] ?? 0) + (input.suspendedSolidKgPerH[id] ?? 0));
      checks.push({ name: `${name} · ${id} mass flow`, actual: residual, expected: 0, bound, pass: Number.isFinite(residual) && Math.abs(residual) <= bound });
    }
  };
  if (filter) check('Filter', slurry, [filter.cake, filter.filtrate]);
  if (dryer) check('Dryer', filter?.cake ?? slurry, [dryer.product, { vaporKgPerH: dryer.vaporKgPerH }]);
  return { status: checks.every(item => item.pass) ? 'PASS' : 'FAIL', ...ledger, slurry, filter, dryer, checks };
}
