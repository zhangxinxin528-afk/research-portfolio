// Reuse project reaction/set IDs while keeping aqueous and vapor standard states distinct.
export function toGenericAqueousSet(model, id = 'aqueous-set') {
  return {
    aqueousSpecies: structuredClone(model.species),
    reactions: model.reactions.map(r => ({ id: r.id, name: r.id, type: 'equilibrium', phase: 'aqueous', basis: 'molal-activity',
      stoichiometry: structuredClone(r.stoichiometry), ...(r.solid ? { solid: r.solid } : {}),
      ...(r.temperatureRangeK ? { temperatureRangeK: [...r.temperatureRangeK] } : {}),
      equilibriumConstant: { method: 'log-k', log10K: r.log10K, referenceTemperatureK: r.referenceTemperatureK,
        ...(r.deltaHJPerMol !== undefined ? { deltaHJPerMol: r.deltaHJPerMol } : {}), source: structuredClone(r.source) } })),
    reactionSets: [{ id, name: id, reactionIds: model.reactions.map(r => r.id) }],
    specification: { reactionSetId: id, temperatureK: model.temperatureK, pressurePa: model.pressurePa,
      activityModel: model.activityModel, chargeEquation: model.chargeEquation, balances: structuredClone(model.balances),
      ...(model.protonSpecies ? { protonSpecies: model.protonSpecies } : {}),
      ...(model.tolerance !== undefined ? { tolerance: model.tolerance } : {}),
      ...(model.maxIterations !== undefined ? { maxIterations: model.maxIterations } : {}) },
  };
}

export function fromGenericAqueousSet(project, specification) {
  const set = project.reactionSets.find(s => s.id === specification.reactionSetId);
  if (!set) throw new Error(`Unknown aqueous reaction set: ${specification.reactionSetId}`);
  const reactions = set.reactionIds.map(id => {
    const reaction = project.reactions.find(r => r.id === id);
    if (reaction?.type !== 'equilibrium' || reaction.phase !== 'aqueous' || reaction.basis !== 'molal-activity' || reaction.equilibriumConstant?.method !== 'log-k')
      throw new Error(`${id}: select an aqueous molal-activity reaction with an explicit log-k constant. Vapor fugacity and liquid molar-concentration parameters cannot be reinterpreted.`);
    const k = reaction.equilibriumConstant;
    return { id, stoichiometry: structuredClone(reaction.stoichiometry), ...(reaction.solid ? { solid: reaction.solid } : {}),
      log10K: k.log10K, referenceTemperatureK: k.referenceTemperatureK, source: structuredClone(k.source),
      ...(k.deltaHJPerMol !== undefined ? { deltaHJPerMol: k.deltaHJPerMol } : {}),
      ...(reaction.temperatureRangeK ? { temperatureRangeK: [...reaction.temperatureRangeK] } : {}) };
  });
  return { kind: 'aqueous-equilibrium', model: { species: structuredClone(project.aqueousSpecies), reactions,
    balances: structuredClone(specification.balances), temperatureK: specification.temperatureK, pressurePa: specification.pressurePa,
    activityModel: specification.activityModel, chargeEquation: specification.chargeEquation,
    ...(specification.protonSpecies ? { protonSpecies: specification.protonSpecies } : {}),
    ...(specification.tolerance !== undefined ? { tolerance: specification.tolerance } : {}),
    ...(specification.maxIterations !== undefined ? { maxIterations: specification.maxIterations } : {}) } };
}
