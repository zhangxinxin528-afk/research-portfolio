// Project acceptance targets, not an industry certification or uncertainty model.
// An accepted dataset applies only to its recorded method, mixture and conditions.
export const PROPERTY_ACCEPTANCE_POLICY = Object.freeze({
  id: 'lunaV0.1-property-targets-v1',
  bubbleTemperature: { absolute: 1, unit: 'K' },
  vaporMethanolMoleFraction: { absolute: 0.02, unit: 'mol/mol' },
  vaporMoleFraction: { absolute: 0.02, unit: 'mol/mol' },
  liquidDensity: { relative: 0.01, unit: 'kg/m³' },
  density: { relative: 0.01, unit: 'kg/m³' },
  enthalpyOfVaporization: { relative: 0.05, unit: 'kJ/mol' },
  excessMolarEnthalpy: { absolute: 0.1, relative: 0.05, unit: 'kJ/mol' },
  isobaricEnthalpyDifference: { absolute: 0.1, relative: 0.02, unit: 'kJ/kg' },
});

export function assessPropertyReference(row) {
  if (row.conditionIssue) return { status: 'EXCLUDED_CONDITION_CONFLICT', reason: row.conditionIssue };
  if (row.sourceKind === 'reference-formulation') return { status: 'REFERENCE_CONSISTENCY_ONLY' };
  if (row.physicalChecksPassed === false) return { status: 'EXCLUDED_PHYSICAL_FAILURE' };
  const target = PROPERTY_ACCEPTANCE_POLICY[row.property];
  if (!target) return { status: 'NO_TARGET' };
  const prediction = row.nativePrediction ?? row.prediction;
  if (!Number.isFinite(prediction) || !Number.isFinite(row.reference)) return { status: 'NO_PREDICTION' };
  const error = Math.abs(prediction - row.reference);
  const limit = Math.max(target.absolute ?? 0, (target.relative ?? 0) * Math.abs(row.reference));
  return { status: error <= limit ? 'WITHIN_TARGET' : 'OUTSIDE_TARGET', absoluteError: error, limit,
    unit: target.unit, policyId: PROPERTY_ACCEPTANCE_POLICY.id };
}

export function summarizePropertyAcceptance(rows) {
  const points = rows.map(row => ({ id: row.id, property: row.property, ...assessPropertyReference(row) }));
  const counts = Object.fromEntries([...new Set(points.map(point => point.status))]
    .map(status => [status, points.filter(point => point.status === status).length]));
  return { policyId: PROPERTY_ACCEPTANCE_POLICY.id, counts, points,
    experimentalAccuracyEstablished: false,
    scope: 'Screening of recorded predictions. Dataset targets do not qualify untested mixtures, extrapolated temperatures or the current browser engine. Conflicted conditions and physical failures are excluded.' };
}

export function groupPropertyReferences(rows) {
  return [...Map.groupBy(rows, row => JSON.stringify([row.sourceId, row.propertyMethod, row.compounds, row.property])).values()].map(points => ({
    compounds: points[0].compounds, property: points[0].property, propertyMethod: points[0].propertyMethod,
    points: points.length, meanAbsoluteError: points.reduce((sum, point) => sum + Math.abs(point.prediction - point.reference), 0) / points.length,
    maximumAbsoluteError: Math.max(...points.map(point => Math.abs(point.prediction - point.reference))),
    counts: summarizePropertyAcceptance(points).counts,
  }));
}
