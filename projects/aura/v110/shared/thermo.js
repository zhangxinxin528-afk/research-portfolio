import { DEFAULT_M2_INPUT } from '../m2/input.js';
import { getNativeDynamicCatalog } from '../catalog/native-dynamic-catalog.js';
import { getFullNativeCatalog, getFullNativeProfileCandidates } from '../catalog/full-native-catalog.js';
import { NRTL_COMPOUNDS, createNrtlThermo, nrtlPairs, pairKey } from './nrtl.js';
import { UNIFAC_COMPOUNDS, getUnifacCompoundInfo } from '../catalog/native-unifac.js';

// Metadata and native element identities share one table; the engine retains its correlations.
const fullCatalog = getFullNativeCatalog();
const compatible = getNativeDynamicCatalog().entries.map(entry => entry.catalog);
const compatibleIds = new Set(compatible.map(entry => entry.id));
const catalog = [...compatible, ...fullCatalog.entries.filter(entry => !compatibleIds.has(entry.catalog.id)).map(entry => entry.catalog)];
const prCandidates = getFullNativeProfileCandidates('peng-robinson');
export const PR_COMPOUNDS = Object.freeze([...compatible.filter(entry => prCandidates.includes(entry.id)).map(entry => entry.id),
  ...prCandidates.filter(id => !compatibleIds.has(id))]);
const profiles = [
  { id: 'suspended-solids', label: 'Suspended solids', compounds: ['Water', 'Calcium Carbonate (Calcite)'],
    description: 'Mechanical separation of pre-existing calcite particles in water, 25–50 °C at 1 atm. Constant solid Cp approximation; no dissolution, precipitation or electrolyte equilibrium.' },
  { id: 'water-steam', label: 'Pure water · Steam Tables', compounds: ['Water'] },
  { id: 'nrtl', label: 'Liquid mixtures · NRTL', compounds: ['Water', 'Ethanol'], availableCompounds: NRTL_COMPOUNDS,
    thermo: DEFAULT_M2_INPUT.thermo, description: 'Explicit sourced binary parameters from the native NRTL bank. Every selected pair needs coefficients; missing or conflicting records require sourced input. No automatic estimation or measured mixture-accuracy qualification.' },
  { id: 'original-unifac', label: 'Predictive mixtures · Original UNIFAC', compounds: ['Ethanol', 'Water'], availableCompounds: UNIFAC_COMPOUNDS,
    description: 'AURA activity equations with native original-UNIFAC groups. Every directed group interaction is required. Enthalpy uses native Lee–Kesler; density uses Rackett / native experimental correlations. Parameter completeness does not establish temperature validity or measured mixture accuracy.' },
  { id: 'peng-robinson', label: 'General compounds · Peng–Robinson', compounds: ['Methane', 'Ethane', 'Propane'],
    availableCompounds: PR_COMPOUNDS, description: 'Uses native DWSIM correlations and default binary parameters. Execution checks do not establish experimental accuracy; assess the property method and interaction data for the selected system.' },
];

export function getThermoOptions() { return structuredClone(profiles); }
export function getCompoundCatalog() { return structuredClone(catalog); }
export function getCompoundMetadata() {
  return structuredClone(Object.fromEntries(fullCatalog.entries.map(entry => [entry.catalog.id, {
    cas: entry.native.cas, source: entry.native.source.currentDatabase,
    criticalTemperatureK: entry.native.criticalTemperatureK, criticalPressurePa: entry.native.criticalPressurePa,
    formationEnthalpyKJPerKg: entry.native.formationEnthalpyKJPerKg,
    formationGibbsEnergyKJPerKg: entry.native.formationGibbsEnergyKJPerKg,
    formationEnthalpyStatus: entry.native.formationEnthalpyStatus,
    formationGibbsEnergyStatus: entry.native.formationGibbsEnergyStatus,
    prIssues: entry.pr.issues, reactionElements: entry.pr.reactionElements,
    originalUnifac: getUnifacCompoundInfo(entry.catalog.id),
    modelLimitations: entry.native.fusionTemperatureK > 0 ? [] : ['Fusion temperature is missing. Solid equilibrium is unavailable; some native pressure–enthalpy calculations may fail.'],
    applicability: 'Native correlations; no general validated temperature range or experimental accuracy claim.'
  }])));
}

export function applyThermoProfile(project, profile, compounds = profile.compounds) {
  const next = structuredClone(project);
  const methodChanged = next.propertyMethod !== profile.id;
  if (!methodChanged && next.compounds.length === compounds.length && compounds.every(compound => next.compounds.includes(compound))) return next;
  next.propertyMethod = profile.id;
  next.compounds = [...compounds];
  for (const unit of next.units) if (unit.type === 'absorption_column') delete unit.spec.initialEstimates;
  if (profile.id === 'nrtl') {
    const previous = !methodChanged && next.thermo ? nrtlPairs(next.thermo) : [];
    next.thermo = createNrtlThermo(compounds);
    if (previous.length) next.thermo = { nrtlPairs: nrtlPairs(next.thermo).map(pair =>
      previous.find(record => pairKey(record.compound1, record.compound2) === pairKey(pair.compound1, pair.compound2)) ?? pair), source: next.thermo.source };
  }
  else if (!methodChanged && profile.id === 'peng-robinson' && next.thermo?.prPairs)
    next.thermo.prPairs = next.thermo.prPairs.filter(pair => compounds.includes(pair.compound1) && compounds.includes(pair.compound2));
  else if (methodChanged) {
    if (profile.thermo) next.thermo = structuredClone(profile.thermo);
    else delete next.thermo;
  }
  for (const unit of next.units.filter(unit => unit.type === 'feed' || unit.type === 'recycle')) {
    const input = unit.type === 'feed' ? unit.spec : unit.spec.initial;
    if (input) input.massFractions = Object.fromEntries(compounds.map(compound => [compound, input.massFractions?.[compound] ?? 0]));
  }
  return next;
}
