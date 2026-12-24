// Independent AURA implementation of the Davies equation at 25 °C.
// Equation: USGS PHREEQC v3, SOLUTION_SPECIES. A=0.509 (water, 298.15 K).
export function daviesLogGamma(charge, ionicStrength) {
  const root = Math.sqrt(ionicStrength);
  return -.509 * charge ** 2 * (root / (1 + root) - .3 * ionicStrength);
}

export const ELECTROLYTE_SALTS = {
  nacl: { label: 'Sodium chloride', formula: 'NaCl', ions: [['Na+', 1, 1], ['Cl-', -1, 1]] },
  ammonium_sulfate: { label: 'Ammonium sulfate', formula: '(NH4)2SO4', ions: [['NH4+', 1, 2], ['SO4²−', -2, 1]] },
  calcium_chloride: { label: 'Calcium chloride', formula: 'CaCl2', ions: [['Ca²+', 2, 1], ['Cl-', -1, 2]] },
};

// Three independently reviewed values, Hamer & Wu (1972), Table 16, p.1067.
export function naclReference(molality, predictedGamma) {
  const meanGamma = new Map([[.01, .903], [.1, .779], [1, .657]]).get(molality);
  return meanGamma === undefined ? null : { meanGamma, relativeErrorPercent: 100 * (predictedGamma / meanGamma - 1),
    source: 'https://srd.nist.gov/jpcrdreprint/1.3253108.pdf', table: 'Hamer & Wu (1972), Table 16, 25 °C', scope: 'Selected evaluated experimental-data values; no interpolation or global accuracy claim.' };
}

export function calculateNaclCorrelation(molality) {
  if (!Number.isFinite(molality) || molality < .001 || molality > 6.144) throw new Error('AURA NaCl scope: 0.001–6.144 mol/kg water at 25 °C.');
  // Hamer & Wu eq.2.8 and Table 16; parameters retain the original molality basis.
  const root = Math.sqrt(molality);
  const meanIonicActivityCoefficient = 10 ** (-.5108 * root / (1 + 1.4495 * root) + .020442 * molality + .0057927 * molality ** 2 - .0002886 * molality ** 3);
  return { model: 'AURA NaCl · Hamer–Wu correlation', temperatureK: 298.15, pressurePa: 101325,
    ionicStrengthMolPerKgWater: molality, meanIonicActivityCoefficient, meanIonicActivity: meanIonicActivityCoefficient * molality, species: [],
    source: 'https://srd.nist.gov/jpcrdreprint/1.3253108.pdf', reference: naclReference(molality, meanIonicActivityCoefficient),
    scope: 'Binary NaCl–water only, 25 °C, 0.001–6.144 mol/kg water. Published correlation for mean salt activity; no individual-ion activity, pH, reaction, precipitation, phase-equilibrium or heat-duty prediction.' };
}

export function calculateDavies(saltId, saltMolality) {
  const salt = ELECTROLYTE_SALTS[saltId];
  if (!salt || !Number.isFinite(saltMolality) || saltMolality < 0) throw new Error('Choose a salt and a nonnegative molality.');
  const ionicStrengthMolPerKgWater = salt.ions.reduce((sum, [, charge, count]) => sum + .5 * saltMolality * count * charge ** 2, 0);
  // Deliberately narrow educational scope; this is not a concentrated-brine model.
  if (ionicStrengthMolPerKgWater > .1 + 1e-12) throw new Error('Davies teaching scope: ionic strength ≤ 0.1 mol/kg water. Reduce the salt molality.');
  const species = salt.ions.map(([name, charge, count]) => {
    const molalityMolPerKgWater = saltMolality * count;
    const gamma = 10 ** daviesLogGamma(charge, ionicStrengthMolPerKgWater);
    return { name, charge, molalityMolPerKgWater, gamma, activity: gamma * molalityMolPerKgWater };
  });
  const count = salt.ions.reduce((sum, ion) => sum + ion[2], 0);
  const meanIonicActivityCoefficient = Math.exp(species.reduce((sum, ion, i) => sum + salt.ions[i][2] * Math.log(ion.gamma), 0) / count);
  return { model: 'AURA Davies', temperatureK: 298.15, pressurePa: 101325, ionicStrengthMolPerKgWater,
    meanIonicActivityCoefficient, species, reference: saltId === 'nacl' ? naclReference(saltMolality, meanIonicActivityCoefficient) : null,
    source: 'https://water.usgs.gov/water-resources/software/PHREEQC/documentation/phreeqc3-html/phreeqc3-50.htm',
    scope: '25 °C dilute aqueous solution; complete dissociation is an input assumption. No pH, ion pairing, reaction equilibrium, precipitation, phase equilibrium or heat duty prediction.' };
}
