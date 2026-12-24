import { solveAqueous } from './equilibrium.js';
import { filterSlurry, cakeFilter, dryCake } from './solids.js';
import { solveClosedAqueous, filterPhaseStream, streamTotals } from './streams.js';

export function calculateAqueous(request) {
  switch (request.kind) {
    case 'aqueous-equilibrium': return solveAqueous(request.model);
    case 'slurry-filter': return filterSlurry(request.specification);
    case 'cake-filter': return cakeFilter(request.specification);
    case 'isothermal-dryer': return dryCake(request.specification);
    case 'aqueous-stream-equilibrium': return solveClosedAqueous(request.chemistry, request.inlet);
    case 'aqueous-filter-train': return calculateFilterTrain(request);
    default: throw new Error(`Unsupported aqueous calculation: ${request.kind}`);
  }
}

function calculateFilterTrain({ chemistry, inlet, filterSpecification }) {
  const equilibrium = solveClosedAqueous(chemistry, inlet);
  const filter = filterPhaseStream(chemistry, equilibrium.outlet, filterSpecification);
  const feed = streamTotals(chemistry, inlet), cake = streamTotals(chemistry, filter.cake), filtrate = streamTotals(chemistry, filter.filtrate);
  const elementResidualMolPerS = Object.fromEntries(Object.entries(feed.elementMolarFlowMolPerS).map(([id, amount]) =>
    [id, amount - cake.elementMolarFlowMolPerS[id] - filtrate.elementMolarFlowMolPerS[id]]));
  return { equilibrium, filter, checks: { elementResidualMolPerS,
    massResidualKgPerS: feed.massFlowKgPerS - cake.massFlowKgPerS - filtrate.massFlowKgPerS,
    chargeResidualMolPerS: feed.chargeMolarFlowMolPerS - cake.chargeMolarFlowMolPerS - filtrate.chargeMolarFlowMolPerS,
    waterFilterResidualKgPerS: equilibrium.outlet.solvent.massFlowKgPerS - filter.cake.solvent.massFlowKgPerS - filter.filtrate.solvent.massFlowKgPerS } };
}
