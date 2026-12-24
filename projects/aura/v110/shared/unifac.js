// Check physical parameter completeness once, before compiling an activity model.
export function inspectUnifacModel(compounds, data) {
  const issues = [], mainGroups = new Set();
  for (const compound of compounds) {
    const counts = data.compounds[compound];
    if (!counts || !Object.keys(counts).length) {
      issues.push({ code: 'UNIFAC_GROUPS', compound, message: `No original-UNIFAC groups are recorded for ${compound}.` }); continue;
    }
    let r = 0, q = 0;
    for (const [id, count] of Object.entries(counts)) {
      const group = data.groups[id];
      if (!group || !Number.isInteger(group.mainGroup) || group.mainGroup <= 0
        || !Number.isFinite(count) || count <= 0 || !Number.isFinite(group.r) || group.r < 0
        || !Number.isFinite(group.q) || group.q < 0) {
        issues.push({ code: 'UNIFAC_SUBGROUP', compound, subgroup: id, message: `Missing or invalid UNIFAC subgroup ${id} for ${compound}.` }); continue;
      }
      mainGroups.add(group.mainGroup); r += count * group.r; q += count * group.q;
    }
    if (!(Number.isFinite(r) && r > 0 && Number.isFinite(q) && q > 0)) issues.push({ code: 'UNIFAC_SIZE', compound, message: `Positive finite UNIFAC volume and surface sums are required for ${compound}.` });
  }
  for (const from of mainGroups) for (const to of mainGroups) if (from !== to && !Number.isFinite(data.interactions[from]?.[to]))
    issues.push({ code: 'UNIFAC_INTERACTION', from, to, message: `Missing directed UNIFAC interaction ${from} → ${to}.` });
  return { ok: issues.length === 0, issues, model: 'original-unifac', parameterTemperatureValidityK: data.source.parameterTemperatureValidityK };
}
