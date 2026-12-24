import { solveAqueous } from './equilibrium.js';
const sum = values => values.reduce((a, b) => a + b, 0);
const maxAbs = values => Math.max(0, ...values.map(Math.abs));
const scale = (values, fraction) => Object.fromEntries(Object.entries(values).map(([id, value]) => [id, value * fraction]));

function speciesLedger(chemistry, stream) {
  const solvents = chemistry.species.filter(s => s.phase === 'solvent');
  if (solvents.length !== 1 || solvents[0].id !== stream.solvent.speciesId) throw new Error('Closed aqueous streams require one explicitly identified water solvent.');
  for (const s of chemistry.species) if (!(s.molarMassKgPerMol > 0) || !s.molarMassSource) throw new Error(`${s.id}: source-tagged molar mass is required for a closed mass-flow ledger.`);
  const byId = new Map(chemistry.species.map(s => [s.id, s]));
  for (const phase of ['aqueous', 'solid']) {
    for (const [id, rate] of Object.entries(stream.phases[phase].molarFlowMolPerS))
      if (byId.get(id)?.phase !== phase || !(rate >= 0)) throw new Error(`${id}: incoming molar flow must be nonnegative and belong to its declared phase.`);
  }
  if (!(stream.solvent.massFlowKgPerS >= 0)) throw new Error('Stream water flow must be nonnegative.');
  return { byId, solvent: solvents[0] };
}

function flowOf(stream, id, solvent) {
  if (id === solvent.id) return stream.solvent.massFlowKgPerS / solvent.molarMassKgPerMol;
  return stream.phases.aqueous.molarFlowMolPerS[id] ?? stream.phases.solid.molarFlowMolPerS[id] ?? 0;
}

export function streamTotals(chemistry, stream) {
  const { solvent } = speciesLedger(chemistry, stream);
  const elements = [...new Set(chemistry.species.flatMap(s => Object.keys(s.elements)))];
  const elementMolarFlowMolPerS = Object.fromEntries(elements.map(e => [e,
    sum(chemistry.species.map(s => (s.elements[e] ?? 0) * flowOf(stream, s.id, solvent)))]));
  return { elementMolarFlowMolPerS,
    chargeMolarFlowMolPerS: sum(chemistry.species.map(s => s.charge * flowOf(stream, s.id, solvent))),
    massFlowKgPerS: sum(chemistry.species.map(s => s.molarMassKgPerMol * flowOf(stream, s.id, solvent))) };
}

// Select independent stoichiometric rows; check every row after solving the extents.
function reactionExtents(chemistry, delta) {
  const reactions = chemistry.reactions;
  if (!reactions.length) return { values: [], maximumSpeciesResidualMolPerS: maxAbs(Object.values(delta)) };
  const rows = chemistry.species.filter(s => s.phase !== 'solvent').map(s => [
    ...reactions.map(r => r.stoichiometry[s.id] ?? 0), delta[s.id] ?? 0]);
  let rank = 0;
  for (let column = 0; column < reactions.length; column++) {
    let pivot = rank;
    for (let i = rank + 1; i < rows.length; i++) if (Math.abs(rows[i][column]) > Math.abs(rows[pivot][column])) pivot = i;
    if (Math.abs(rows[pivot][column]) < 1e-12) throw new Error('Closed stream requires independent reaction stoichiometry.');
    [rows[rank], rows[pivot]] = [rows[pivot], rows[rank]];
    const divisor = rows[rank][column]; rows[rank] = rows[rank].map(value => value / divisor);
    for (let i = 0; i < rows.length; i++) if (i !== rank) {
      const factor = rows[i][column]; rows[i] = rows[i].map((value, j) => value - factor * rows[rank][j]);
    }
    rank++;
  }
  const values = rows.slice(0, reactions.length).map(row => row[reactions.length]);
  const residuals = chemistry.species.filter(s => s.phase !== 'solvent').map(s =>
    (delta[s.id] ?? 0) - sum(reactions.map((r, i) => (r.stoichiometry[s.id] ?? 0) * values[i])));
  return { values, maximumSpeciesResidualMolPerS: maxAbs(residuals) };
}

export function makePhaseStream(chemistry, { id, temperatureK, pressurePa, waterKgPerS, aqueousMolPerS, solidMolPerS }) {
  const solvent = chemistry.species.find(s => s.phase === 'solvent');
  const phase = (type, molarFlowMolPerS) => ({ molarFlowMolPerS: { ...molarFlowMolPerS },
    massFlowKgPerS: Object.fromEntries(Object.entries(molarFlowMolPerS).map(([id, rate]) => [id,
      rate * chemistry.species.find(s => s.id === id && s.phase === type).molarMassKgPerMol])) });
  return { schemaVersion: 1, id, temperatureK, pressurePa,
    solvent: { speciesId: solvent.id, massFlowKgPerS: waterKgPerS },
    phases: { aqueous: phase('aqueous', aqueousMolPerS), solid: phase('solid', solidMolPerS) },
    properties: { enthalpyFlowW: { status: 'UNAVAILABLE', reason: 'Phase/species caloric and excess solution enthalpy data are not qualified.' },
      densityKgPerM3: { status: 'UNAVAILABLE', reason: 'Partial molar volume and density data are not qualified.' } } };
}

export function solveClosedAqueous(chemistry, inlet) {
  const { solvent } = speciesLedger(chemistry, inlet);
  if (!(inlet.solvent.massFlowKgPerS > 0)) throw new Error('Aqueous equilibrium requires positive incoming water flow.');
  const feedTotals = streamTotals(chemistry, inlet);
  const waterTolerance = chemistry.waterFlowToleranceKgPerS ?? 1e-12;
  const speciesTolerance = chemistry.speciesFlowToleranceMolPerS ?? 1e-10;
  const inventory = Object.fromEntries(chemistry.species.filter(s => s.phase !== 'solvent').map(s => [s.id, flowOf(inlet, s.id, solvent)]));
  const analytical = chemistry.balances.map(b => ({ ...b,
    totalMolPerS: sum(Object.entries(b.coefficients).map(([id, coefficient]) => coefficient * (inventory[id] ?? 0))) }));
  const evaluate = waterKgPerS => {
    const equilibrium = solveAqueous({ ...chemistry, temperatureK: inlet.temperatureK, pressurePa: inlet.pressurePa,
      balances: analytical.map(({ totalMolPerS, ...b }) => ({ ...b, totalMolPerKgWater: totalMolPerS / waterKgPerS })) });
    const aqueousMolPerS = Object.fromEntries(equilibrium.distribution.map(s => [s.id, s.molalityMolPerKgWater * waterKgPerS]));
    const solidMolPerS = Object.fromEntries(equilibrium.solids.map(s => [s.id, s.amountMolPerKgWater * waterKgPerS]));
    const delta = Object.fromEntries(Object.keys(inventory).map(id => [id, (aqueousMolPerS[id] ?? solidMolPerS[id] ?? 0) - inventory[id]]));
    const extents = reactionExtents(chemistry, delta);
    const reactionWaterMolPerS = sum(chemistry.reactions.map((r, i) => (r.stoichiometry[solvent.id] ?? 0) * extents.values[i]));
    const predictedWaterKgPerS = inlet.solvent.massFlowKgPerS + solvent.molarMassKgPerMol * reactionWaterMolPerS;
    return { equilibrium, aqueousMolPerS, solidMolPerS, extents, reactionWaterMolPerS, predictedWaterKgPerS,
      residualKgPerS: waterKgPerS - predictedWaterKgPerS };
  };
  let waterKgPerS = inlet.solvent.massFlowKgPerS;
  let state;
  let iteration = 0;
  for (; iteration < 30; iteration++) {
    state = evaluate(waterKgPerS);
    if (Math.abs(state.residualKgPerS) <= waterTolerance) break;
    const step = Math.max(waterKgPerS * 1e-5, waterTolerance);
    const derivative = (evaluate(waterKgPerS + step).residualKgPerS - state.residualKgPerS) / step;
    const newWater = waterKgPerS - state.residualKgPerS / derivative;
    if (!(newWater > 0)) throw new Error('Reaction/solid formation exhausts the aqueous solvent; positive-water model is unavailable.');
    waterKgPerS = newWater;
  }
  if (iteration === 30) throw new Error('Closed water-flow equilibrium did not converge.');
  if (state.extents.maximumSpeciesResidualMolPerS > speciesTolerance) throw new Error('Analytical balances do not close the reaction species inventory.');
  const outlet = makePhaseStream(chemistry, { id: `${inlet.id}-equilibrated`, temperatureK: inlet.temperatureK, pressurePa: inlet.pressurePa,
    waterKgPerS, aqueousMolPerS: state.aqueousMolPerS, solidMolPerS: state.solidMolPerS });
  const outletTotals = streamTotals(chemistry, outlet);
  const elementResidualMolPerS = Object.fromEntries(Object.entries(feedTotals.elementMolarFlowMolPerS).map(([e, rate]) => [e, rate - outletTotals.elementMolarFlowMolPerS[e]]));
  const massResidualKgPerS = feedTotals.massFlowKgPerS - outletTotals.massFlowKgPerS;
  const chargeResidualMolPerS = feedTotals.chargeMolarFlowMolPerS - outletTotals.chargeMolarFlowMolPerS;
  const massDataResidualsKgPerMol = chemistry.reactions.map(r => ({ id: r.id, residual:
    sum(Object.entries(r.stoichiometry).map(([id, coefficient]) => coefficient * chemistry.species.find(s => s.id === id).molarMassKgPerMol)) }));
  const balanced = maxAbs(Object.values(elementResidualMolPerS)) <= speciesTolerance && Math.abs(chargeResidualMolPerS) <= speciesTolerance
    && Math.abs(massResidualKgPerS) <= (chemistry.massFlowToleranceKgPerS ?? 1e-10);
  return { status: balanced ? 'CONVERGED' : 'BALANCE_GAP', outlet, equilibrium: state.equilibrium,
    reactionExtentsMolPerS: Object.fromEntries(chemistry.reactions.map((r, i) => [r.id, state.extents.values[i]])),
    reactionWaterMolPerS: state.reactionWaterMolPerS, waterIterations: iteration,
    checks: { status: balanced ? 'PASS' : 'BALANCE_GAP', waterResidualKgPerS: state.residualKgPerS, maximumSpeciesResidualMolPerS: state.extents.maximumSpeciesResidualMolPerS,
      elementResidualMolPerS, maximumElementResidualMolPerS: maxAbs(Object.values(elementResidualMolPerS)), chargeResidualMolPerS,
      massResidualKgPerS, reactionMolarMassDataResidualsKgPerMol: massDataResidualsKgPerMol },
    scope: 'Closed component/element/water ledger for the declared dilute fixed-water-activity model and candidate pure solids. Hydrate/reaction water included. No caloric, density, kinetics or omitted-species/global stability qualification.' };
}

export function filterPhaseStream(chemistry, inlet, { solidCaptureFraction, liquidToCakeFraction }) {
  for (const f of [solidCaptureFraction, liquidToCakeFraction]) if (!(f >= 0 && f <= 1)) throw new Error('Filter phase fractions must lie between zero and one.');
  const stream = (id, liquidFraction, solidFraction) => makePhaseStream(chemistry, {
    id, temperatureK: inlet.temperatureK, pressurePa: inlet.pressurePa,
    waterKgPerS: inlet.solvent.massFlowKgPerS * liquidFraction,
    aqueousMolPerS: scale(inlet.phases.aqueous.molarFlowMolPerS, liquidFraction),
    solidMolPerS: scale(inlet.phases.solid.molarFlowMolPerS, solidFraction) });
  return { cake: stream(`${inlet.id}-cake`, liquidToCakeFraction, solidCaptureFraction),
    filtrate: stream(`${inlet.id}-filtrate`, 1 - liquidToCakeFraction, 1 - solidCaptureFraction),
    energy: { status: 'UNAVAILABLE' }, scope: 'Specified mechanical phase splits; dissolved species and water follow the liquid together.' };
}
