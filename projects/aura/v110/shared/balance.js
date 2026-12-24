import { KNOWN_ELEMENTS } from './reaction.js';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const sum = values => {
  const value = values.every(finite) ? values.reduce((total, item) => total + item, 0) : null;
  return finite(value) ? value : null;
};
const multiply = (a, b) => finite(a) && finite(b) && finite(a * b) ? a * b : null;
const difference = (a, b) => finite(a) && finite(b) && finite(a - b) ? a - b : null;

/** Boundary readback totals, not a new PASS/FAIL check or a replacement for solver validation. */
export function buildFlowsheetBalance(inputModel, readback) {
  const units = inputModel.units ?? [], streams = inputModel.streams ?? [], compounds = inputModel.compounds ?? [];
  const elements = [...new Set(compounds.flatMap(compound => Object.keys(KNOWN_ELEMENTS[compound] ?? {})))];
  const reactors = ['conversion_reactor', 'pfr', 'cstr', 'equilibrium_reactor', 'gibbs_reactor'];
  const hasReaction = units.some(unit => reactors.includes(unit.type));
  const issues = [], add = (path, message) => issues.push({ path, message });
  const number = (value, path, nonnegative = false) => {
    if (finite(value) && (!nonnegative || value >= 0)) return value;
    add(path, nonnegative ? 'A nonnegative finite readback value is required.' : 'A finite readback value is missing.'); return null;
  };
  const boundaryStreams = [], seen = new Set();
  const formulas = Object.fromEntries(compounds.map(compound => {
    const known = KNOWN_ELEMENTS[compound], actual = readback?.thermo?.elementCounts?.[compound];
    if (!known) { add(`thermo.elementCounts.${compound}`, 'This compound is absent from the independent element table; its element totals are unavailable.'); return [compound, null]; }
    if (actual && elements.some(element => (actual[element] ?? 0) !== (known[element] ?? 0))) {
      add(`thermo.elementCounts.${compound}`, 'Engine element counts disagree with the independent molecular formula; these element data cannot be used.'); return [compound, null];
    }
    return [compound, known];
  }));

  for (const unit of units.filter(item => item.type === 'feed' || item.type === 'product')) {
    const direction = unit.type === 'feed' ? 'in' : 'out';
    const edges = streams.filter(stream => direction === 'in' ? stream.source?.unitId === unit.id : stream.target?.unitId === unit.id);
    if (edges.length !== 1) add(`units.${unit.id}`, 'Each external feed or product must connect to exactly one boundary stream.');
    // Retain an unavailable boundary for disconnected objects; never silently omit a missing feed/product.
    for (const edge of edges.length ? edges : [null]) {
      const key = `${direction}:${edge?.id ?? unit.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const streamId = edge?.id ?? null, stream = readback?.streams?.[streamId], path = `streams.${streamId ?? unit.id}`;
      const empty = finite(stream?.massFlowKgPerS) && Math.abs(stream.massFlowKgPerS) <= 1e-12;
      const massFlowKgPerS = empty ? 0 : number(stream?.massFlowKgPerS, `${path}.massFlowKgPerS`, true);
      const compoundMolarFlows = Object.fromEntries(compounds.map(compound => [compound, empty ? 0
        : number(stream?.composition?.[compound]?.molarFlowMolPerS, `${path}.composition.${compound}.molarFlowMolPerS`, true)]));
      const elementMolarFlows = Object.fromEntries(elements.map(element => [element, empty ? 0 : sum(compounds.map(compound => multiply(compoundMolarFlows[compound], formulas[compound] ? formulas[compound][element] ?? 0 : null)))]));
      const sensibleEnthalpyFlowKW = empty ? 0 : multiply(massFlowKgPerS, number(stream?.enthalpyKJPerKg, `${path}.enthalpyKJPerKg`));
      const formationTerms = compounds.map(compound => {
        if (empty) return 0;
        const formation = readback?.thermo?.formationEnthalpyKJPerKg?.[compound];
        const fraction = stream?.massFractions?.[compound];
        if (!finite(formation) || !finite(fraction) || fraction < 0 || fraction > 1) {
          if (hasReaction) add(`${path}.formation.${compound}`, 'Reaction energy totals require native standard formation enthalpies and valid mass fractions. Missing values are not treated as zero.');
          return null;
        }
        return multiply(multiply(massFlowKgPerS, fraction), formation);
      });
      const formationEnthalpyFlowKW = sum(formationTerms);
      boundaryStreams.push({ direction, unitId: unit.id, streamId, massFlowKgPerS, compoundMolarFlows, elementMolarFlows,
        sensibleEnthalpyFlowKW, formationEnthalpyFlowKW, totalEnthalpyFlowKW: hasReaction ? sum([sensibleEnthalpyFlowKW, formationEnthalpyFlowKW]) : sensibleEnthalpyFlowKW });
    }
  }

  const energyUnits = [];
  for (const unit of units) {
    if (![...reactors, 'heater', 'flash', 'three_phase_separator', 'distillation_column', 'absorption_column', 'pump', 'compressor', 'expander', 'heat_exchanger'].includes(unit.type)) continue;
    const data = readback?.units?.[unit.id];
    const row = { unitId: unit.id, type: unit.type, heatDutyKW: null, powerKW: null, heatLossKW: null,
      heatIntoProcessKW: 0, workIntoProcessKW: 0, internalHeatDutyKW: null };
    if ([...reactors, 'heater', 'flash', 'three_phase_separator', 'distillation_column', 'absorption_column'].includes(unit.type)) {
      row.heatDutyKW = number(data?.heatDutyKW, `units.${unit.id}.heatDutyKW`); row.heatIntoProcessKW = row.heatDutyKW;
    } else if (['pump', 'compressor', 'expander'].includes(unit.type)) {
      row.powerKW = number(data?.powerKW, `units.${unit.id}.powerKW`, true);
      row.workIntoProcessKW = multiply(row.powerKW, unit.type === 'expander' ? -1 : 1);
    } else {
      row.internalHeatDutyKW = finite(data?.heatDutyKW) ? data.heatDutyKW : null;
      row.heatLossKW = number(data?.heatLossKW, `units.${unit.id}.heatLossKW`, true);
      row.heatIntoProcessKW = multiply(row.heatLossKW, -1);
    }
    row.available = finite(row.heatIntoProcessKW) && finite(row.workIntoProcessKW); energyUnits.push(row);
  }
  const incoming = boundaryStreams.filter(row => row.direction === 'in'), outgoing = boundaryStreams.filter(row => row.direction === 'out');
  if (!incoming.length || !outgoing.length) add('boundary', 'At least one external feed and one external product stream are required.');
  const total = (rows, pick) => rows.length ? sum(rows.map(pick)) : null;
  const aggregate = pick => {
    const input = total(incoming, pick), output = total(outgoing, pick), residual = difference(input, output);
    return { in: input, out: output, residual, available: residual !== null };
  };
  const mass = aggregate(row => row.massFlowKgPerS);
  const compoundTotals = Object.fromEntries(compounds.map(compound => [compound, aggregate(row => row.compoundMolarFlows[compound])]));
  const elementTotals = Object.fromEntries(elements.map(element => [element, aggregate(row => row.elementMolarFlows[element])]));
  const sensible = aggregate(row => row.sensibleEnthalpyFlowKW), formation = aggregate(row => row.formationEnthalpyFlowKW);
  const basis = hasReaction ? 'formation-corrected' : 'sensible';
  const energyFlows = hasReaction ? aggregate(row => row.totalEnthalpyFlowKW) : sensible;
  const heatIntoProcessKW = sum(energyUnits.map(row => row.heatIntoProcessKW)), workIntoProcessKW = sum(energyUnits.map(row => row.workIntoProcessKW));
  const residualKW = difference(sum([energyFlows.in, heatIntoProcessKW, workIntoProcessKW]), energyFlows.out);
  const energy = { basis, sensibleInKW: sensible.in, sensibleOutKW: sensible.out, formationInKW: formation.in, formationOutKW: formation.out,
    inKW: energyFlows.in, outKW: energyFlows.out, heatIntoProcessKW, workIntoProcessKW, residualKW, available: residualKW !== null };
  return { available: issues.length === 0 && mass.available && Object.values(compoundTotals).every(item => item.available)
      && Object.values(elementTotals).every(item => item.available) && energy.available,
    hasReaction, boundaryStreams, energyUnits, totals: { mass, compounds: compoundTotals, elements: elementTotals, energy }, issues,
    notes: [
      'Only external feed and product boundaries are counted; internal and recycle streams are excluded. A direct feed-to-product stream may appear once on each boundary.',
      'Material residual is inlet minus outlet. Energy residual is inlet enthalpy flow plus external heat and shaft work minus outlet enthalpy flow. Available indicates data availability, not a passed balance check.',
      hasReaction ? 'With reactions, component flows may change; total mass and element residuals describe conservation. Energy includes native sensible enthalpy and standard formation enthalpy at 25 °C. Missing formation enthalpies prevent an energy residual calculation.'
        : 'Without reactions, energy uses the native sensible enthalpy reference. Missing standard formation enthalpies are not invented and do not affect these sensible enthalpy totals.',
      'Elements use an independent table of known molecular formulas, checked against native element metadata when available.',
      'Heater, reactor and separator duties are positive into the flowsheet. Pump and compressor consumption is positive; expander generation is negative. Internal exchanger heat transfer is excluded; external heat loss is negative.',
    ] };
}
