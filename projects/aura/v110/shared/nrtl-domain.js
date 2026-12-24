// Optional ranges are source declarations, never inferred experimental validity.
const finite = value => typeof value === 'number' && Number.isFinite(value);
const key = pair => JSON.stringify([pair.compound1, pair.compound2].sort());
const declared = model => (model.thermo?.nrtlPairs ?? []).filter(pair => pair.temperatureRangeK !== undefined);

export function validateNrtlTemperatureRanges(pairs) {
  return pairs.flatMap((pair, index) => {
    if (pair.temperatureRangeK === undefined) return [];
    const range = pair.temperatureRangeK;
    return Array.isArray(range) && range.length === 2 && range.every(finite) && range[0] > 0 && range[1] > range[0]
      ? [] : [{ path: `thermo.nrtlPairs[${index}].temperatureRangeK`, code: 'NRTL_TEMPERATURE_RANGE',
        message: 'Provide an optional positive, increasing source-declared range [minimum K, maximum K].' }];
  });
}

export function nrtlSpecifiedTemperatureIssues(project) {
  const points = project.units.flatMap(unit => {
    const spec = unit.spec;
    return [['temperatureK', spec.temperatureK], ['outletTemperatureK', spec.outletTemperatureK],
      ['hotOutletTemperatureK', spec.hotOutletTemperatureK], ['initial.temperatureK', spec.initial?.temperatureK],
      ...(spec.initialEstimates?.temperatureK ?? []).map((value, index) => [`initialEstimates.temperatureK[${index}]`, value])]
      .filter(([, value]) => finite(value)).map(([field, temperatureK]) => ({ path: `units.${unit.id}.spec.${field}`, unitId: unit.id, temperatureK }));
  });
  return temperatureIssues(declared(project), points);
}

function temperatureIssues(pairs, points) {
  return pairs.flatMap(pair => points.filter(point => {
    const [low, high] = pair.temperatureRangeK;
    return !finite(point.temperatureK) || point.temperatureK < low || point.temperatureK > high;
  }).map(point => ({ ...point, code: 'NRTL_TEMPERATURE_DOMAIN', pair: [pair.compound1, pair.compound2],
    message: `${pair.compound1} / ${pair.compound2} parameters are declared for ${pair.temperatureRangeK.join('–')} K; temperature is ${point.temperatureK} K.` })));
}

export function nrtlReadbackTemperatureIssues(model, readback, { initial = false } = {}) {
  const pairs = declared(model), issues = [];
  if (!pairs.length) return issues;
  for (const pair of pairs) {
    const actual = readback.thermo?.nrtlPairs?.find(record => key(record) === key(pair));
    for (const field of ['source', 'temperatureRangeK', 'temperatureRangeOrigin']) {
      const expected = field === 'temperatureRangeOrigin' ? 'user-declared' : pair[field];
      if (JSON.stringify(actual?.[field]) !== JSON.stringify(expected)) issues.push({
        path: `thermo.nrtlPairs.${pair.compound1}.${pair.compound2}.${field}`, code: 'NRTL_PARAMETER_METADATA',
        message: `Stored NRTL ${field} differs from the source declaration.`, actual: actual?.[field], expected });
    }
  }
  const inputIds = initial ? new Set(model.streams.filter(edge => model.units.some(unit =>
    unit.id === edge.source.unitId && unit.type === 'feed')).map(edge => edge.id)) : null;
  const points = Object.entries(readback.streams ?? {}).filter(([id, stream]) => stream.massFlowKgPerS > 1e-12 && (!initial || inputIds.has(id)))
    .map(([id, stream]) => ({ path: `streams.${id}.temperatureK`, streamId: id, temperatureK: stream.temperatureK }));
  for (const [id, unit] of Object.entries(readback.units ?? {})) {
    if (!unit.calculated) continue;
    for (const stage of unit.stages ?? []) if (stage.liquidMolarFlowMolPerS > 1e-12 || stage.vaporMolarFlowMolPerS > 1e-12)
      points.push({ path: `units.${id}.stages.${stage.stage}.temperatureK`, unitId: id, temperatureK: stage.temperatureK });
    for (const [index, point] of (unit.profile ?? []).entries())
      points.push({ path: `units.${id}.profile.${index}.temperatureK`, unitId: id, temperatureK: point.temperatureK });
  }
  if (!points.length) issues.push({ path: 'streams', code: 'NRTL_TEMPERATURE_POINTS', message: 'No nonempty NRTL temperature readback is available.' });
  issues.push(...temperatureIssues(pairs, points));
  return issues;
}
