import { makePhaseStream } from './streams.js';

// Editable source-tagged demonstration; molar masses are consistent test data.
export function createDefaultAqueousRequest() {
  const weights = { H: 1.00794e-3, O: 15.9994e-3, Ca: 40.078e-3, S: 32.065e-3 };
  const species = (id, charge, elements, phase = 'aqueous') => ({ id, charge, elements, phase,
    molarMassKgPerMol: Object.entries(elements).reduce((sum, [element, count]) => sum + count * weights[element], 0),
    molarMassSource: { kind: 'consistent-mathematical-atomic-mass-fixture' } });
  const chemistry = { temperatureK: 298.15, pressurePa: 101325, activityModel: 'ideal', chargeEquation: 'checked',
    species: [species('calcium', 2, { Ca: 1 }), species('sulfate', -2, { S: 1, O: 4 }),
      species('water', 0, { H: 2, O: 1 }, 'solvent'), species('gypsum', 0, { Ca: 1, S: 1, O: 6, H: 4 }, 'solid')],
    reactions: [{ id: 'gypsum-dissolution', solid: 'gypsum', stoichiometry: { gypsum: -1, calcium: 1, sulfate: 1, water: 2 },
      log10K: -4.58, referenceTemperatureK: 298.15, deltaHJPerMol: -109,
      source: { url: 'https://water.usgs.gov/water-resources/software/PHREEQC/documentation/phreeqc3-html/phreeqc3-36.htm',
        locator: 'Example data block 1, Gypsum',
        qualification: 'USGS documentation value; fixed water activity and chosen ideal/Davies approximation, not an experimental validation.' } }],
    balances: [{ id: 'total-calcium', totalMolPerKgWater: .02, coefficients: { calcium: 1, gypsum: 1 } },
      { id: 'total-sulfur', totalMolPerKgWater: .02, coefficients: { sulfate: 1, gypsum: 1 } }] };
  return { kind: 'aqueous-filter-train', chemistry,
    inlet: makePhaseStream(chemistry, { id: 'feed', temperatureK: 298.15, pressurePa: 101325,
      waterKgPerS: 1, aqueousMolPerS: { calcium: .02, sulfate: .02 }, solidMolPerS: {} }),
    filterSpecification: { solidCaptureFraction: .95, liquidToCakeFraction: .1 } };
}
