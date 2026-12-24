import { inspectMixtureData } from './mixture-data.js';
import { nrtlPairs, NRTL_FIELDS } from './nrtl.js';

export function inspectPropertyReadiness(project, capabilities) {
  const method = project.propertyMethod, compounds = project.compounds, checks = [];
  const add = (label, status, message) => checks.push({ label, status, message });
  const available = method === 'water-steam' ? ['Water'] : method === 'suspended-solids' ? ['Water', 'Calcium Carbonate (Calcite)'] : capabilities?.propertyMethodCompounds?.[method] ?? capabilities?.compounds;
  const unsupported = available ? compounds.filter(id => !available.includes(id)) : [];
  const methodAvailable = !capabilities || capabilities.propertyMethods.includes(method);
  add('Compounds', !compounds.length || unsupported.length || !methodAvailable ? 'blocked' : 'available',
    !methodAvailable ? 'This property method is unavailable in this engine.' : !compounds.length ? 'Select at least one compound.' : unsupported.length ? `Unavailable: ${unsupported.join(', ')}.` : `${compounds.length} selected compound(s).`);
  const pairs = method === 'nrtl' && project.thermo ? nrtlPairs(project.thermo) : method === 'peng-robinson' ? project.thermo?.prPairs ?? [] : [];
  const data = inspectMixtureData(method, compounds, pairs);
  if (['nrtl', 'peng-robinson', 'original-unifac'].includes(method)) {
    const records = data.pairs ?? [];
    const missing = records.filter(row => !row.complete);
    const incompleteNrtl = method === 'nrtl' && (missing.length || pairs.some(row => NRTL_FIELDS.some(key => !Number.isFinite(row[key])) || !row.source?.trim()));
    const blocked = method === 'original-unifac' ? !data.ok : method === 'nrtl' ? incompleteNrtl : missing.some(row => row.nativeStatus !== 'default-zero');
    const assumptions = method === 'peng-robinson' ? records.filter(row => row.nativeStatus === 'default-zero').length : 0;
    const conflicts = records.filter(row => row.conflictingCoefficients && row.parameterOrigin !== 'user-declared').length;
    add('Mixture parameters', blocked ? 'blocked' : assumptions || conflicts ? 'review' : 'available',
      blocked ? method === 'original-unifac' ? (data.issues ?? []).map(row => row.message).join(' ') : 'Supply complete sourced parameters for every selected pair.'
        : assumptions || conflicts ? `${assumptions} zero-kij assumption(s); ${conflicts} source conflict(s). Review Mixture data below.` : 'Required parameter records are available.');
    if (compounds.length > 1) {
      const temperatures = project.units.flatMap(unit => ['temperatureK', 'outletTemperatureK', 'hotOutletTemperatureK'].map(key => unit.spec[key])).filter(Number.isFinite);
      const ranges = method === 'nrtl' ? pairs.map(row => row.temperatureRangeK) : records.map(row => row.temperatureValidityK);
      const outside = ranges.some(range => Array.isArray(range) && range.length === 2 && temperatures.some(t => t < range[0] || t > range[1]));
      const unknown = method === 'original-unifac' || ranges.length !== compounds.length * (compounds.length - 1) / 2 || ranges.some(range => !Array.isArray(range));
      add('Temperature ranges', outside ? 'blocked' : unknown ? 'review' : 'available', outside ? 'A specified temperature is outside a declared pair range.'
        : unknown ? 'Some parameter ranges are not recorded. Check sources before using this mixture.' : 'Specified temperatures are within declared ranges; calculated internal temperatures still require checking.');
    }
  }
  add('Accuracy', 'review', 'Data availability is checked here. Experimental accuracy depends on the mixture and operating conditions.');
  return { method, status: checks.some(row => row.status === 'blocked') ? 'blocked' : checks.some(row => row.status === 'review') ? 'review' : 'available',
    dataAvailable: !checks.some(row => row.status === 'blocked'), checks };
}
