const finite = value => typeof value === 'number' && Number.isFinite(value);

export function validateAbsorptionSpec(spec, project, unitId) {
  const issues = [], add = (field, message) => issues.push({ field, code: 'ABSORPTION_SPEC', message });
  if (!['absorption', 'stripping', 'liquid-liquid'].includes(spec.mode)) add('mode', 'Choose absorption, stripping or liquid extraction.');
  if (spec.mode === 'liquid-liquid' && (project.propertyMethod !== 'nrtl' || !Array.isArray(project.thermo?.nrtlPairs)))
    add('mode', 'Liquid extraction requires complete sourced NRTL pairs.');
  if (!Number.isInteger(spec.stageCount) || spec.stageCount < 4 || spec.stageCount > 100)
    add('stageCount', 'Use 4–100 theoretical equilibrium stages, numbered from the top.');
  if (!finite(spec.topPressurePa) || spec.topPressurePa <= 0) add('topPressurePa', 'Top absolute pressure must be positive.');
  if (!finite(spec.pressureDropPa) || spec.pressureDropPa < 0) add('pressureDropPa', 'Column pressure drop must be nonnegative.');
  if (!Number.isInteger(spec.maximumIterations) || spec.maximumIterations < 1 || spec.maximumIterations > 500)
    add('maximumIterations', 'Use an iteration limit from 1 to 500.');
  if (spec.solvingMethod !== 'naphtali-sandholm') add('solvingMethod', 'Select the Naphtali–Sandholm solver.');
  for (const key of ['internalTolerance', 'externalTolerance'])
    if (spec[key] !== undefined && spec[key] !== 1e-10) add(key, 'The qualified stage solver uses a tolerance of 1e-10.');
  if (spec.mode === 'liquid-liquid' && !spec.initialEstimates) add('initialEstimates', 'Supply a two-liquid initial profile for the equilibrium stages.');
  if (spec.initialEstimates) {
    const profile = spec.initialEstimates, n = spec.stageCount, compounds = project.compounds.length;
    const scalarRows = ['temperatureK', 'phase1MolarFlowMolPerS', 'phase2MolarFlowMolPerS'];
    const compositionRows = ['phase1Composition', 'phase2Composition'];
    if (Object.keys(profile).some(key => ![...scalarRows, ...compositionRows].includes(key))) add('initialEstimates', 'Use temperatureK, phase1/phase2 molar flows and compositions only.');
    for (const key of scalarRows) if (!Array.isArray(profile[key]) || profile[key].length !== n || profile[key].some(value => !finite(value) || value <= 0))
      add(`initialEstimates.${key}`, 'Supply one positive finite value per stage.');
    for (const key of compositionRows) if (!Array.isArray(profile[key]) || profile[key].length !== n || profile[key].some(row => !Array.isArray(row) || row.length !== compounds
      || row.some(value => !finite(value) || value < 0 || value > 1) || Math.abs(row.reduce((sum, value) => sum + value, 0) - 1) > 1e-12))
      add(`initialEstimates.${key}`, 'Supply one normalized composition per stage, in project compound order.');
  }
  const incoming = project.streams.filter(stream => stream?.target?.unitId === unitId).map(stream => stream.id);
  const stages = spec.feedStages;
  if (!stages || typeof stages !== 'object' || Array.isArray(stages)) add('feedStages', 'Assign a stage to each inlet stream.');
  else {
    if (incoming.length < 2 || incoming.length > 6) add('feedStages', 'Connect 2–6 inlet streams.');
    if (Object.keys(stages).length !== incoming.length || incoming.some(id => !Object.hasOwn(stages, id)))
      add('feedStages', 'Feed stage keys must match the connected inlet stream IDs.');
    for (const [id, stage] of Object.entries(stages))
      if (!Number.isInteger(stage) || stage < 1 || stage > spec.stageCount) add(`feedStages.${id}`, 'Each feed stage must lie between 1 and the stage count.');
    if (![1, spec.stageCount].every(stage => Object.values(stages).includes(stage)))
      add('feedStages', 'Supply a feed at the top and bottom stages.');
  }
  return issues;
}
