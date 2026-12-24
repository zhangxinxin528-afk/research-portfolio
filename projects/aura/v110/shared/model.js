import { createHash } from './browser-hash.js';
import { DEFAULT_M2_INPUT } from '../m2/input.js';
import { getCompoundCatalog, PR_COMPOUNDS } from './thermo.js';
import { NRTL_COMPOUNDS, NRTL_FIELDS, NRTL_PAIR_FIELDS, pairKey, createNrtlThermo } from './nrtl.js';
import { validateNrtlTemperatureRanges, nrtlSpecifiedTemperatureIssues } from './nrtl-domain.js';
import { DEFAULT_REACTION, validateReaction } from './reaction.js';
import { validateKineticReactions, validatePfrSpec, validateCstrSpec, reactionPhases, nativeKineticParameters } from './kinetics.js';
import { validateEquilibriumReactorSpec, validateGibbsReactorSpec, validateReactionFormationData } from './equilibrium.js';
import { validateAbsorptionSpec } from './separation.js';
import { inspectUnifacMixture } from '../catalog/native-unifac.js';
import { inspectProjectPrPair, validatePrPairs, normalizePrPairs, prSpecifiedTemperatureIssues } from './pr.js';

const supportedCompounds = getCompoundCatalog().map(compound => compound.id).filter(Boolean);
const SPEC_LABELS = {
  temperatureK: 'Feed temperature (K)', pressurePa: 'Feed absolute pressure (Pa)', massFlowKgPerS: 'Feed mass flow (kg/s)',
  outletTemperatureK: 'Outlet temperature (K)', heatDutyW: 'Heat duty (W)', pressureDropPa: 'Pressure drop (Pa)',
  outletPressurePa: 'Outlet absolute pressure (Pa)', pressureIncreasePa: 'Pressure increase (Pa)', efficiencyPercent: 'Efficiency (%)',
  conversionPercent: 'Base reactant conversion (%)', hotPressureDropPa: 'Hot-side pressure drop (Pa)', coldPressureDropPa: 'Cold-side pressure drop (Pa)',
  splitFraction: 'Outlet 1 split fraction',
  solidRecoveryPercent: 'Solid recovery (%)', liquidRecoveryPercent: 'Liquid recovery to fluid outlet (%)',
  hotOutletTemperatureK: 'Hot-side outlet temperature (K)',
  refluxRatio: 'Reflux ratio', bottomsMolarFlowMolPerS: 'Bottoms molar flow (mol/s)', topPressurePa: 'Top absolute pressure (Pa)',
};
const PORT_LABELS = {
  in: 'Material inlet', out: 'Material outlet', in1: 'Inlet 1', in2: 'Inlet 2', vapor: 'Vapor outlet', liquid: 'Liquid outlet',
  liquid2: 'Second liquid outlet',
  hot_in: 'Hot-side inlet', hot_out: 'Hot-side outlet', cold_in: 'Cold-side inlet', cold_out: 'Cold-side outlet',
  out1: 'Outlet 1', out2: 'Outlet 2',
  distillate: 'Liquid distillate', bottoms: 'Liquid bottoms',
  top: 'Top outlet', in3: 'Inlet 3', in4: 'Inlet 4', in5: 'Inlet 5', in6: 'Inlet 6',
  fluid: 'Fluid outlet', solids: 'Wet solids outlet',
};

export const PORTS = Object.freeze({
  feed: { inputs: [], outputs: ['out'] }, product: { inputs: ['in'], outputs: [] },
  heater: { inputs: ['in'], outputs: ['out'] }, mixer: { inputs: ['in1', 'in2'], outputs: ['out'] },
  pump: { inputs: ['in'], outputs: ['out'] },
  valve: { inputs: ['in'], outputs: ['out'] },
  heat_exchanger: { inputs: ['hot_in', 'cold_in'], outputs: ['hot_out', 'cold_out'] },
  flash: { inputs: ['in'], outputs: ['vapor', 'liquid'] },
  three_phase_separator: { inputs: ['in'], outputs: ['vapor', 'liquid', 'liquid2'] },
  distillation_column: { inputs: ['in'], outputs: ['distillate', 'bottoms'] },
  absorption_column: { inputs: ['in', 'in2', 'in3', 'in4', 'in5', 'in6'], outputs: ['top', 'bottoms'] },
  conversion_reactor: { inputs: ['in'], outputs: ['vapor', 'liquid'] },
  equilibrium_reactor: { inputs: ['in'], outputs: ['vapor', 'liquid'] },
  gibbs_reactor: { inputs: ['in'], outputs: ['vapor', 'liquid'] },
  pfr: { inputs: ['in'], outputs: ['out'] },
  cstr: { inputs: ['in'], outputs: ['out'] },
  splitter: { inputs: ['in'], outputs: ['out1', 'out2'] },
  solids_separator: { inputs: ['in'], outputs: ['fluid', 'solids'] },
  recycle: { inputs: ['in'], outputs: ['out'] },
  compressor: { inputs: ['in'], outputs: ['out'] }, expander: { inputs: ['in'], outputs: ['out'] },
});
export const UNIT_SPEC_FIELDS = Object.freeze({
  feed: ['temperatureK', 'pressurePa', 'massFlowKgPerS', 'massFractions'], product: [],
  heater: ['mode', 'outletTemperatureK', 'heatDutyW', 'pressureDropPa'],
  pump: ['mode', 'outletPressurePa', 'pressureIncreasePa', 'efficiencyPercent'],
  valve: ['mode', 'outletPressurePa', 'pressureDropPa'],
  heat_exchanger: ['mode', 'heatDutyW', 'hotOutletTemperatureK', 'hotPressureDropPa', 'coldPressureDropPa', 'overallCoefficientWPerM2K', 'areaM2', 'flowDirection'],
  conversion_reactor: ['mode', 'conversionPercent', 'pressureDropPa', 'reaction'],
  equilibrium_reactor: ['reactionSetId', 'mode', 'pressureDropPa', 'outletTemperatureK'],
  gibbs_reactor: ['mode', 'pressureDropPa', 'outletTemperatureK', 'phase', 'reactiveCompounds'],
  pfr: ['catalystMassKg', 'catalystVoidFraction', 'catalystDataSource', 'reactionSetId', 'mode', 'volumeM3', 'pressureDropPa', 'volumeStepFraction', 'solver', 'outletTemperatureK', 'odeAbsoluteTolerance', 'odeRelativeTolerance'],
  cstr: ['catalystMassKg', 'catalystDataSource', 'reactionSetId', 'mode', 'volumeM3', 'pressureDropPa', 'steadyStateTolerance', 'maximumIterations', 'initialTimeSteps'],
  mixer: ['pressureBehavior'], flash: ['mode'], three_phase_separator: ['mode', 'temperatureK', 'pressurePa', 'phaseCount'], splitter: ['splitFraction'],
  solids_separator: ['solidRecoveryPercent', 'liquidRecoveryPercent'],
  recycle: ['initial', 'maximumIterations', 'temperatureToleranceK', 'pressureTolerancePa', 'massFlowToleranceKgPerS'],
  compressor: ['outletPressurePa', 'efficiencyPercent'], expander: ['outletPressurePa', 'efficiencyPercent'],
  distillation_column: ['stageCount', 'feedStage', 'refluxRatio', 'bottomsMolarFlowMolPerS', 'topPressurePa', 'pressureDropPa', 'maximumIterations', 'solvingMethod', 'reuseConvergedProfile'],
  absorption_column: ['mode', 'stageCount', 'feedStages', 'topPressurePa', 'pressureDropPa', 'maximumIterations', 'solvingMethod', 'internalTolerance', 'externalTolerance', 'initialEstimates'],
});
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const identifier = (v) => typeof v === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(v);
const own = (v, k) => Object.hasOwn(v, k);
const canonical = (v) => Array.isArray(v) ? v.map(canonical) : isObject(v)
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v;

function firstDirectedCycle(units, streams) {
  const outgoing = new Map(units.map(unit => [unit.id, []]));
  for (const stream of streams) outgoing.get(stream.source.unitId).push(stream);
  const visited = new Set(), active = new Map(), unitPath = [], streamPath = [];
  function visit(id) {
    visited.add(id); active.set(id, unitPath.length); unitPath.push(id);
    for (const stream of outgoing.get(id)) {
      const next = stream.target.unitId;
      if (active.has(next)) {
        const start = active.get(next);
        return { unitIds: unitPath.slice(start), streamIds: [...streamPath.slice(start), stream.id] };
      }
      if (!visited.has(next)) {
        streamPath.push(stream.id);
        const cycle = visit(next);
        if (cycle) return cycle;
        streamPath.pop();
      }
    }
    unitPath.pop(); active.delete(id);
    return null;
  }
  for (const unit of units) if (!visited.has(unit.id)) {
    const cycle = visit(unit.id);
    if (cycle) return cycle;
  }
  return null;
}

/** Structural errors prevent saving; specification/connectivity issues only prevent running. */
export function validateProject(raw) {
  const issues = [];
  let structural = true;
  const add = (path, code, message, ref = {}, fatal = false) => {
    issues.push({ path, code, message, ...ref });
    if (fatal) structural = false;
  };
  const shape = (value, allowed, path, ref = {}) => {
    if (!isObject(value)) { add(path, 'INVALID_OBJECT', 'A complete data object is required. Check the corresponding structure in the imported file.', ref, true); return false; }
    for (const key of Object.keys(value)) if (!allowed.includes(key)) add(`${path}.${key}`, 'UNKNOWN_FIELD', `Field "${key}" is unsupported. Remove it from the imported data.`, ref, true);
    return true;
  };
  if (!shape(raw, ['schemaVersion', 'name', 'propertyMethod', 'compounds', 'thermo', 'units', 'streams', 'provenance', 'reactions', 'reactionSets'], 'project'))
    return { ok: false, canRun: false, issues };
  if (raw.schemaVersion !== 3) add('schemaVersion', 'SCHEMA_VERSION', 'Import a project with schemaVersion 3.', {}, true);
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 200) add('name', 'INVALID_NAME', 'Enter a project name of 1–200 characters, not only whitespace.', {}, true);
  if (!['water-steam', 'nrtl', 'original-unifac', 'peng-robinson', 'suspended-solids'].includes(raw.propertyMethod)) add('propertyMethod', 'PROPERTY_METHOD', 'Choose a supported property method.', {}, true);
  if (!Array.isArray(raw.compounds) || !raw.compounds.length || raw.compounds.some((v) => !supportedCompounds.includes(v)) || new Set(raw.compounds).size !== raw.compounds.length)
    add('compounds', 'COMPOUNDS', 'Select at least one catalog compound, without duplicates.', {}, true);
  if (!Array.isArray(raw.units) || raw.units.length > 100) add('units', 'UNIT_LIST', 'The unit list must be an array with at most 100 units.', {}, true);
  if (!Array.isArray(raw.streams) || raw.streams.length > 200) add('streams', 'STREAM_LIST', 'The stream list must be an array with at most 200 streams.', {}, true);
  for (const field of ['reactions', 'reactionSets']) {
    if (raw[field] !== undefined && (!Array.isArray(raw[field]) || raw[field].some(value => !isObject(value) || typeof value.id !== 'string')))
      add(field, 'KINETIC_COLLECTION', 'Use an array of reaction objects with string IDs.', {}, true);
  }
  if (!structural) return { ok: false, canRun: false, issues };
  for (const issue of validateKineticReactions(raw)) add(issue.path, issue.code, issue.message);
  if (raw.propertyMethod === 'water-steam' && (raw.compounds.length !== 1 || raw.compounds[0] !== 'Water'))
    add('compounds', 'METHOD_COMPOUNDS', 'Steam Tables support pure water only. Keep Water or select a property method suited to the selected compounds.');
  if (raw.propertyMethod === 'nrtl' && raw.compounds.some(compound => !NRTL_COMPOUNDS.includes(compound)))
    add('compounds', 'METHOD_COMPOUNDS', 'Select compounds listed for the NRTL profile.');
  if (raw.propertyMethod === 'original-unifac')
    for (const issue of inspectUnifacMixture(raw.compounds).issues) add('compounds', issue.code, issue.message);
  if (raw.propertyMethod === 'peng-robinson' && raw.compounds.some(compound => !PR_COMPOUNDS.includes(compound)))
    add('compounds', 'METHOD_COMPOUNDS', 'A selected compound lacks qualified native data for this Peng–Robinson profile. Inspect its catalog data or choose another property method.');
  if (raw.propertyMethod === 'peng-robinson') for (const [index, first] of raw.compounds.entries()) for (const second of raw.compounds.slice(index + 1)) {
    const pair = inspectProjectPrPair(first, second, Array.isArray(raw.thermo?.prPairs) ? raw.thermo.prPairs : []);
    if (pair.asymmetric) add('compounds', 'PR_ASYMMETRIC_PARAMETER', `Native PR coefficients differ by direction for ${first} / ${second}: ${pair.kij} versus ${pair.reverseKij}. A reviewed symmetric correlation is required before calculation.`);
  }
  if (raw.propertyMethod === 'suspended-solids' && (raw.compounds.length !== 2 || !raw.compounds.includes('Water') || !raw.compounds.includes('Calcium Carbonate (Calcite)')))
    add('compounds', 'METHOD_COMPOUNDS', 'Suspended solids currently requires Water and Calcium Carbonate (Calcite).');
  let thermo;
  if (raw.thermo !== undefined && shape(raw.thermo, ['nrtl', 'nrtlPairs', 'prPairs', 'source'], 'thermo') && raw.thermo.nrtl !== undefined) {
    if (raw.propertyMethod === 'nrtl' && (raw.compounds.length !== 2 || !raw.compounds.includes('Water') || !raw.compounds.includes('Ethanol')))
      add('thermo.nrtl', 'NRTL_PAIR', 'The legacy binary record supports Water/Ethanol only. Use explicit pairs for another mixture.');
    const n = raw.thermo.nrtl;
    if (shape(n, ['compound1', 'compound2', 'A12', 'A21', 'B12', 'B21', 'C12', 'C21', 'alpha12'], 'thermo.nrtl')) {
      if (n.compound1 !== 'Ethanol' || n.compound2 !== 'Water') add('thermo.nrtl', 'NRTL_PAIR', 'NRTL compound order must be Ethanol as compound 1 and Water as compound 2.');
      for (const k of ['A12', 'A21', 'B12', 'B21', 'C12', 'C21', 'alpha12']) if (!finite(n[k])) add(`thermo.nrtl.${k}`, 'NRTL_COEFFICIENT', `Enter a valid number for NRTL parameter ${k}.`);
      for (const k of ['C12', 'C21']) if (finite(n[k]) && n[k] !== 0) add(`thermo.nrtl.${k}`, 'UNSUPPORTED_NRTL_COEFFICIENT', `The engine interface supports NRTL A, B and alpha only. Set ${k} to 0.`);
      if (finite(n.alpha12) && (n.alpha12 <= 0 || n.alpha12 >= 1)) add('thermo.nrtl.alpha12', 'NRTL_ALPHA', 'NRTL alpha12 must be greater than 0 and less than 1.');
      thermo = { nrtl: structuredClone(n) };
    }
  }
  if (raw.thermo?.nrtlPairs !== undefined) {
    const pairs = raw.thermo.nrtlPairs, keys = new Set();
    if (!Array.isArray(pairs)) add('thermo.nrtlPairs', 'NRTL_PAIRS', 'Provide an array of explicit binary parameter pairs.');
    else {
      for (const [i, pair] of pairs.entries()) {
        const path = `thermo.nrtlPairs[${i}]`;
        if (!shape(pair, NRTL_PAIR_FIELDS, path)) continue;
        const key = pairKey(pair.compound1, pair.compound2);
        if (!raw.compounds.includes(pair.compound1) || !raw.compounds.includes(pair.compound2) || pair.compound1 === pair.compound2 || keys.has(key))
          add(path, 'NRTL_PAIR', 'Each selected compound pair must appear exactly once, with its explicit parameter direction.');
        keys.add(key);
        for (const field of NRTL_FIELDS) if (!finite(pair[field])) add(`${path}.${field}`, 'NRTL_COEFFICIENT', `Enter a finite value for ${field}.`);
        if (finite(pair.alpha12) && (pair.alpha12 <= 0 || pair.alpha12 >= 1)) add(`${path}.alpha12`, 'NRTL_ALPHA', 'NRTL alpha12 must lie between 0 and 1.');
        if (typeof pair.source !== 'string' || !pair.source.trim()) add(`${path}.source`, 'MISSING_SOURCE', 'State the source of these parameters.');
      }
      for (const [i, first] of raw.compounds.entries()) for (const second of raw.compounds.slice(i + 1))
        if (!keys.has(pairKey(first, second))) add('thermo.nrtlPairs', 'MISSING_NRTL_PAIR', `Missing NRTL parameters: ${first} / ${second}.`);
      if (!issues.some(issue => issue.path.startsWith('thermo.nrtlPairs'))) for (const issue of validateNrtlTemperatureRanges(pairs))
        add(issue.path, issue.code, issue.message);
      thermo = { nrtlPairs: structuredClone(pairs).sort((a, b) => pairKey(a.compound1, a.compound2).localeCompare(pairKey(b.compound1, b.compound2))) };
    }
    if (raw.thermo.nrtl !== undefined) add('thermo', 'NRTL_FORMAT', 'Use either the legacy binary record or the explicit pair array.');
  }
  if (raw.propertyMethod === 'nrtl' && !thermo) add('thermo.nrtl', 'MISSING_THERMO', 'NRTL binary interaction parameters are missing. Enter them in the project property settings.');
  if (raw.thermo?.prPairs !== undefined) {
    if (raw.propertyMethod !== 'peng-robinson' || raw.thermo.nrtl !== undefined || raw.thermo.nrtlPairs !== undefined)
      add('thermo.prPairs', 'PR_METHOD', 'Explicit PR parameters require the Peng–Robinson method, without NRTL parameter records.');
    const parameterIssues = validatePrPairs(raw.compounds, raw.thermo.prPairs);
    for (const issue of parameterIssues) add(issue.path, issue.code, issue.message, {}, issue.fatal);
    if (!parameterIssues.length) thermo = { prPairs: normalizePrPairs(raw.thermo.prPairs) };
  }
  const byId = new Map();
  const allIds = new Set();
  const modelUnits = [];
  for (const [i, unit] of raw.units.entries()) {
    const path = `units[${i}]`;
    const ref = { unitId: unit?.id };
    if (!shape(unit, ['id', 'tag', 'type', 'x', 'y', 'rotation', 'symbolScale', 'spec', 'provenance'], path, ref)) continue;
    if (unit.symbolScale !== undefined && (!Number.isFinite(unit.symbolScale) || unit.symbolScale < .5 || unit.symbolScale > 3))
      add(`${path}.symbolScale`, 'SYMBOL_SCALE', 'Symbol size must be between 50% and 300%.', ref, true);
    if (!identifier(unit.id) || allIds.has(unit.id)) add(`${path}.id`, 'INVALID_ID', 'Unit IDs must be unique, start with a letter, and contain at most 64 letters, digits, underscores or hyphens.', ref, true);
    allIds.add(unit.id);
    if (!own(PORTS, unit.type)) { add(`${path}.type`, 'UNIT_TYPE', `Unit type "${unit.type}" is unsupported. Select a supported unit from the equipment library.`, ref, true); continue; }
    byId.set(unit.id, unit);
    if (typeof unit.tag !== 'string' || !unit.tag.trim() || unit.tag.length > 80) add(`${path}.tag`, 'INVALID_TAG', 'Enter a unit tag of 1–80 characters, not only whitespace.', ref, true);
    for (const axis of ['x', 'y']) if (!finite(unit[axis])) add(`${path}.${axis}`, 'POSITION', `The unit canvas ${axis} coordinate must be a valid number.`, ref, true);
    if (unit.rotation !== undefined && ![0, 90, 180, 270].includes(unit.rotation)) add(`${path}.rotation`, 'ROTATION', 'Unit rotation must be 0, 90, 180 or 270 degrees.', ref, true);
    if (!shape(unit.spec, UNIT_SPEC_FIELDS[unit.type], `${path}.spec`, ref)) continue;
    const s = unit.spec;
    if (raw.propertyMethod === 'suspended-solids' && !['feed', 'product', 'solids_separator'].includes(unit.type))
      add(`${path}.type`, 'SOLIDS_SCOPE', 'This profile currently supports feed, product and mechanical solids separation.', ref);
    const number = (key, min, strict = true) => {
      if (!finite(s[key])) add(`${path}.spec.${key}`, 'MISSING_SPEC', `Enter a valid number for ${SPEC_LABELS[key]}.`, ref);
      else if (strict ? s[key] <= min : s[key] < min) add(`${path}.spec.${key}`, 'OUT_OF_RANGE', `${SPEC_LABELS[key]} must be ${strict ? 'greater than' : 'greater than or equal to'} ${min}; current value: ${s[key]}.`, ref);
    };
    if (unit.type === 'feed') {
      for (const key of ['temperatureK', 'pressurePa', 'massFlowKgPerS']) number(key, 0);
      if (raw.propertyMethod === 'suspended-solids' && (s.temperatureK < 298.15 || s.temperatureK > 323.15 || s.pressurePa !== 101325))
        add(`${path}.spec`, 'SOLIDS_DOMAIN', 'Validated suspended-solids scope: 298.15–323.15 K at 101325 Pa.', ref);
      if (!isObject(s.massFractions)) add(`${path}.spec.massFractions`, 'MISSING_COMPOSITION', 'Enter the feed mass fraction of every project compound. Fractions must sum to 1.', ref);
      else {
        if (Object.keys(s.massFractions).some((k) => !raw.compounds.includes(k))) add(`${path}.spec.massFractions`, 'UNKNOWN_COMPOUND', 'The feed contains a compound not selected in the project. Add it to the project or remove its mass fraction.', ref);
        for (const compound of raw.compounds) if (!finite(s.massFractions[compound]) || s.massFractions[compound] < 0 || s.massFractions[compound] > 1)
          add(`${path}.spec.massFractions.${compound}`, 'INVALID_FRACTION', `Enter the mass fraction of ${compound}, from 0 to 1 inclusive.`, ref);
        const sum = raw.compounds.reduce((total, c) => total + s.massFractions[c], 0);
        if (!finite(sum) || Math.abs(sum - 1) > 1e-10) add(`${path}.spec.massFractions`, 'FRACTION_SUM', `Feed mass fractions sum to ${finite(sum) ? sum : 'unavailable (missing or invalid values)'}, but must sum to 1. Edit the composition; it is not normalized automatically.`, ref);
      }
    }
    if (unit.type === 'heater') {
      if (!['outlet_temperature', 'heat_duty'].includes(s.mode)) add(`${path}.spec.mode`, 'HEATER_MODE', 'Select specified outlet temperature or specified heat duty mode.', ref);
      if (s.mode === 'outlet_temperature') { number('outletTemperatureK', 0); if (own(s, 'heatDutyW')) add(`${path}.spec.heatDutyW`, 'CONFLICTING_SPEC', 'Outlet temperature is specified. Remove the heat duty specification; the engine will calculate it.', ref); }
      if (s.mode === 'heat_duty') { if (!finite(s.heatDutyW)) add(`${path}.spec.heatDutyW`, 'MISSING_SPEC', 'Enter heat duty in W: positive for heating, negative for cooling.', ref); if (own(s, 'outletTemperatureK')) add(`${path}.spec.outletTemperatureK`, 'CONFLICTING_SPEC', 'Heat duty is specified. Remove the outlet temperature specification; the engine will calculate it.', ref); }
      number('pressureDropPa', 0, false);
    }
    if (unit.type === 'pump') {
      if (!['outlet_pressure', 'pressure_increase'].includes(s.mode)) add(`${path}.spec.mode`, 'PUMP_MODE', 'Select outlet absolute pressure or pressure increase.', ref);
      if (s.mode === 'outlet_pressure') {
        number('outletPressurePa', 0);
        if (own(s, 'pressureIncreasePa')) add(`${path}.spec.pressureIncreasePa`, 'CONFLICTING_SPEC', 'Do not specify a pressure increase when outlet absolute pressure is specified.', ref);
      }
      if (s.mode === 'pressure_increase') {
        number('pressureIncreasePa', 0);
        if (own(s, 'outletPressurePa')) add(`${path}.spec.outletPressurePa`, 'CONFLICTING_SPEC', 'Do not specify outlet absolute pressure when a pressure increase is specified.', ref);
      }
      number('efficiencyPercent', 0);
      if (s.efficiencyPercent > 100) add(`${path}.spec.efficiencyPercent`, 'OUT_OF_RANGE', 'Pump efficiency must not exceed 100%.', ref);
    }
    if (['compressor', 'expander'].includes(unit.type)) {
      number('outletPressurePa', 0);
      number('efficiencyPercent', 0);
      if (s.efficiencyPercent > 100) add(`${path}.spec.efficiencyPercent`, 'OUT_OF_RANGE', 'Isentropic efficiency must not exceed 100%.', ref);
    }
    if (unit.type === 'conversion_reactor') {
      if (s.mode !== 'isothermal') add(`${path}.spec.mode`, 'REACTOR_MODE', 'The conversion reactor supports isothermal operation at inlet temperature only.', ref);
      number('conversionPercent', 0, false);
      if (s.conversionPercent > 100) add(`${path}.spec.conversionPercent`, 'OUT_OF_RANGE', 'Base reactant conversion must not exceed 100%.', ref);
      number('pressureDropPa', 0, false);
      if (raw.propertyMethod !== 'peng-robinson') add(`${path}.type`, 'REACTION_PROPERTY_METHOD', 'Gas-phase reactions require the Peng–Robinson property method.', ref);
      for (const issue of validateReaction(own(s, 'reaction') ? s.reaction : DEFAULT_REACTION, raw.compounds))
        add(`${path}.spec.reaction${issue.path ? '.' + issue.path : ''}`, issue.code, issue.message, ref);
    }
    if (['pfr', 'cstr'].includes(unit.type)) {
      if (!['peng-robinson', 'nrtl'].includes(raw.propertyMethod)) add(`${path}.type`, 'REACTION_PROPERTY_METHOD', 'Kinetic reactors require Peng–Robinson or sourced NRTL liquid parameters.', ref);
      if (raw.propertyMethod === 'nrtl' && reactionPhases(s, raw).some(phase => phase !== 'liquid'))
        add(`${path}.type`, 'REACTION_PROPERTY_METHOD', 'NRTL kinetics requires one homogeneous liquid reaction phase.', ref);
      for (const issue of (unit.type === 'pfr' ? validatePfrSpec : validateCstrSpec)(s, raw)) add(`${path}.spec.${issue.path}`, issue.code, issue.message, ref);
    }
    if (['equilibrium_reactor', 'gibbs_reactor'].includes(unit.type)) {
      for (const issue of (unit.type === 'equilibrium_reactor' ? validateEquilibriumReactorSpec : validateGibbsReactorSpec)(s, raw)) add(`${path}.spec.${issue.path}`, issue.code, issue.message, ref);
      for (const issue of validateReactionFormationData(raw.compounds)) add(`${path}.${issue.path}`, issue.code, issue.message, ref);
    }
    if (unit.type === 'heat_exchanger') {
      if (!['heat_duty', 'hot_outlet_temperature', 'ua', 'area'].includes(s.mode)) add(`${path}.spec.mode`, 'HEAT_EXCHANGER_MODE', 'Select heat duty, hot outlet temperature, U and area, or area sizing.', ref);
      if (s.flowDirection !== undefined && !['counter-current', 'co-current'].includes(s.flowDirection)) add(`${path}.spec.flowDirection`, 'HEAT_EXCHANGER_DIRECTION', 'Select counter-current or co-current flow.', ref);
      if (s.mode === 'heat_duty') {
        number('heatDutyW', 0);
        if (own(s, 'hotOutletTemperatureK')) add(`${path}.spec.hotOutletTemperatureK`, 'CONFLICTING_SPEC', 'Remove the hot-side outlet temperature specification when heat duty is specified.', ref);
      }
      if (['hot_outlet_temperature', 'area'].includes(s.mode)) {
        number('hotOutletTemperatureK', 0);
        if (own(s, 'heatDutyW')) add(`${path}.spec.heatDutyW`, 'CONFLICTING_SPEC', 'With hot-side outlet temperature specified, the engine calculates duty. Remove the heat duty specification.', ref);
      }
      if (['ua', 'area'].includes(s.mode)) {
        number('overallCoefficientWPerM2K', 0);
        if (own(s, 'heatDutyW')) add(`${path}.spec.heatDutyW`, 'CONFLICTING_SPEC', 'Heat duty is calculated in U/area modes.', ref);
      }
      if (s.mode === 'ua') {
        number('areaM2', 0);
        if (own(s, 'hotOutletTemperatureK')) add(`${path}.spec.hotOutletTemperatureK`, 'CONFLICTING_SPEC', 'Both outlet temperatures are calculated from U and area.', ref);
      } else if (own(s, 'areaM2')) add(`${path}.spec.areaM2`, 'CONFLICTING_SPEC', 'Specify area only in U and area mode.', ref);
      if (!['ua', 'area'].includes(s.mode) && own(s, 'overallCoefficientWPerM2K')) add(`${path}.spec.overallCoefficientWPerM2K`, 'CONFLICTING_SPEC', 'Specify U only in U/area modes.', ref);
      number('hotPressureDropPa', 0, false);
      number('coldPressureDropPa', 0, false);
    }
    if (unit.type === 'valve') {
      if (!['outlet_pressure', 'pressure_drop'].includes(s.mode)) add(`${path}.spec.mode`, 'VALVE_MODE', 'Select outlet absolute pressure or pressure drop.', ref);
      const specified = s.mode === 'outlet_pressure' ? 'outletPressurePa' : 'pressureDropPa';
      const other = specified === 'outletPressurePa' ? 'pressureDropPa' : 'outletPressurePa';
      number(specified, 0);
      if (own(s, other)) add(`${path}.spec.${other}`, 'CONFLICTING_SPEC', 'Specify either valve outlet absolute pressure or pressure drop, not both.', ref);
    }
    if (unit.type === 'mixer' && s.pressureBehavior !== 'minimum') add(`${path}.spec.pressureBehavior`, 'MIXER_MODE', 'The mixer uses the lowest inlet pressure. Set pressure behavior to minimum.', ref);
    if (unit.type === 'splitter') {
      number('splitFraction', 0, false);
      if (s.splitFraction > 1) add(`${path}.spec.splitFraction`, 'OUT_OF_RANGE', 'Outlet 1 split fraction must not exceed 1. Outlet 2 receives the remaining fraction.', ref);
    }
    if (unit.type === 'solids_separator') {
      if (raw.propertyMethod !== 'suspended-solids') add(`${path}.type`, 'SOLIDS_METHOD', 'Select the suspended solids profile; dissolved salts are not suspended particles.', ref);
      for (const key of ['solidRecoveryPercent', 'liquidRecoveryPercent']) {
        number(key, 0, false);
        if (s[key] > 100) add(`${path}.spec.${key}`, 'OUT_OF_RANGE', 'Recovery must be between 0 and 100%.', ref);
      }
    }
    if (unit.type === 'recycle') {
      if (!Number.isInteger(s.maximumIterations) || s.maximumIterations < 1 || s.maximumIterations > 1000)
        add(`${path}.spec.maximumIterations`, 'RECYCLE_ITERATIONS', 'Maximum iterations must be an integer from 1 to 1000.', ref);
      for (const key of ['temperatureToleranceK', 'pressureTolerancePa', 'massFlowToleranceKgPerS'])
        if (!finite(s[key]) || s[key] <= 0) add(`${path}.spec.${key}`, 'RECYCLE_TOLERANCE', 'Convergence tolerance must be positive.', ref);
      if (shape(s.initial, ['temperatureK', 'pressurePa', 'massFlowKgPerS', 'massFractions'], `${path}.spec.initial`, ref)) {
        for (const key of ['temperatureK', 'pressurePa', 'massFlowKgPerS'])
          if (!finite(s.initial[key]) || s.initial[key] <= 0) add(`${path}.spec.initial.${key}`, 'RECYCLE_INITIAL', 'Enter positive recycle initial values.', ref);
        const fractions = s.initial.massFractions;
        if (!isObject(fractions) || Object.keys(fractions).length !== raw.compounds.length
          || raw.compounds.some(c => !finite(fractions[c]) || fractions[c] < 0 || fractions[c] > 1)
          || Math.abs(raw.compounds.reduce((sum, c) => sum + fractions[c], 0) - 1) > 1e-10)
          add(`${path}.spec.initial.massFractions`, 'RECYCLE_COMPOSITION', 'Initial recycle composition must include all selected compounds with mass fractions summing to 1.', ref);
      }
    }
    if (unit.type === 'flash' && s.mode !== 'equilibrium') add(`${path}.spec.mode`, 'FLASH_MODE', 'Choose equilibrium separation at inlet conditions.', ref);
    if (unit.type === 'three_phase_separator') {
      if (!['equilibrium', 'temperature-pressure'].includes(s.mode)) add(`${path}.spec.mode`, 'FLASH_MODE', 'Choose inlet equilibrium or specified temperature and pressure.', ref);
      if (s.mode === 'temperature-pressure') { number('temperatureK', 0); number('pressurePa', 0); }
      else if (s.temperatureK !== undefined || s.pressurePa !== undefined) add(`${path}.spec`, 'FLASH_SPEC', 'Specify temperature and pressure only in temperature-pressure mode.', ref);
      if (s.phaseCount !== undefined && s.phaseCount !== 3) add(`${path}.spec.phaseCount`, 'FLASH_PHASE_COUNT', 'Connect all three phase outlets.', ref);
    }
    if (unit.type === 'three_phase_separator' && !['nrtl', 'original-unifac'].includes(raw.propertyMethod))
      add(`${path}.type`, 'THREE_PHASE_METHOD', 'Choose NRTL with explicit pairs or Original UNIFAC with complete group parameters.', ref);
    if (unit.type === 'absorption_column') {
      if (!['peng-robinson', 'nrtl'].includes(raw.propertyMethod)) add(`${path}.spec`, 'COLUMN_METHOD', 'Choose Peng–Robinson or NRTL with explicit mixture parameters.', ref);
      for (const issue of validateAbsorptionSpec(s, raw, unit.id)) add(`${path}.spec.${issue.field}`, issue.code, issue.message, ref);
    }
    if (unit.type === 'distillation_column') {
      if (!['peng-robinson', 'nrtl', 'original-unifac'].includes(raw.propertyMethod)) add(`${path}.spec`, 'COLUMN_METHOD', 'Choose Peng–Robinson, NRTL with explicit pairs or Original UNIFAC with complete group parameters.', ref);
      if (!Number.isInteger(s.stageCount) || s.stageCount < 3 || s.stageCount > 100) add(`${path}.spec.stageCount`, 'COLUMN_STAGES', 'The number of theoretical stages must be an integer from 3 to 100, including the condenser and reboiler.', ref);
      if (!Number.isInteger(s.feedStage) || s.feedStage < 2 || s.feedStage >= s.stageCount) add(`${path}.spec.feedStage`, 'COLUMN_FEED_STAGE', 'The feed stage must lie between the condenser and reboiler. Stages are numbered from 1 at the top.', ref);
      for (const key of ['refluxRatio', 'bottomsMolarFlowMolPerS', 'topPressurePa']) number(key, 0);
      number('pressureDropPa', 0, false);
      if (!Number.isInteger(s.maximumIterations) || s.maximumIterations < 1 || s.maximumIterations > 500) add(`${path}.spec.maximumIterations`, 'COLUMN_ITERATIONS', 'The iteration limit must be an integer from 1 to 500.', ref);
      if (s.solvingMethod !== 'bubble-point' && !(raw.propertyMethod === 'peng-robinson' && s.solvingMethod === 'naphtali-sandholm'))
        add(`${path}.spec.solvingMethod`, 'COLUMN_SOLVER', 'Choose bubble-point, or explicit Naphtali–Sandholm for Peng–Robinson.', ref);
      if (s.reuseConvergedProfile !== undefined && typeof s.reuseConvergedProfile !== 'boolean')
        add(`${path}.spec.reuseConvergedProfile`, 'COLUMN_PROFILE_REUSE', 'Use a boolean for converged column profile reuse.', ref);
    }
    modelUnits.push({ id: unit.id, type: unit.type, spec: structuredClone(s) });
  }
  const occupied = new Set();
  const modelStreams = [];
  const successors = new Map(raw.units.filter((u) => u && identifier(u.id)).map((u) => [u.id, []]));
  const predecessors = new Map([...successors.keys()].map((id) => [id, []]));
  for (const [i, stream] of raw.streams.entries()) {
    const path = `streams[${i}]`;
    const ref = { streamId: stream?.id };
    if (!shape(stream, ['id', 'tag', 'source', 'target', 'waypoints', 'provenance'], path, ref)) continue;
    if (!identifier(stream.id) || allIds.has(stream.id)) add(`${path}.id`, 'INVALID_ID', 'Stream IDs must be unique, start with a letter, and contain at most 64 letters, digits, underscores or hyphens.', ref, true);
    allIds.add(stream.id);
    if (typeof stream.tag !== 'string' || !stream.tag.trim() || stream.tag.length > 80) add(`${path}.tag`, 'INVALID_TAG', 'Enter a stream tag of 1–80 characters, not only whitespace.', ref, true);
    let valid = true;
    for (const [end, direction] of [['source', 'outputs'], ['target', 'inputs']]) {
      const point = stream[end];
      if (!shape(point, ['unitId', 'port'], `${path}.${end}`, ref)) { valid = false; continue; }
      const unit = byId.get(point.unitId);
      if (!unit || !PORTS[unit.type][direction].includes(point.port)) { add(`${path}.${end}`, 'INVALID_ENDPOINT', `The stream ${end === 'source' ? 'source must connect to an existing unit outlet' : 'target must connect to an existing unit inlet'}. Check port "${point.port}" on unit "${point.unitId}".`, ref, true); valid = false; continue; }
      const key = `${point.unitId}:${point.port}`;
      if (occupied.has(key)) add(`${path}.${end}`, 'OCCUPIED_PORT', `${PORT_LABELS[point.port]} (${point.port}) on unit "${unit.tag}" is occupied. Each port supports one stream; remove duplicate connections.`, ref, true);
      occupied.add(key);
    }
    if (stream.waypoints !== undefined) {
      if (!Array.isArray(stream.waypoints) || stream.waypoints.length > 100 || stream.waypoints.some((p) => !isObject(p) || !finite(p.x) || !finite(p.y) || Object.keys(p).some((k) => !['x', 'y'].includes(k))))
        add(`${path}.waypoints`, 'WAYPOINTS', 'A stream may have at most 100 waypoints, each containing only finite x and y coordinates.', ref, true);
    }
    if (valid) {
      // Recycle inlet is the tear: its outlet is seeded independently by initial values.
      if (byId.get(stream.target.unitId).type !== 'recycle') {
        successors.get(stream.source.unitId)?.push(stream.target.unitId);
        predecessors.get(stream.target.unitId)?.push(stream.source.unitId);
      }
      modelStreams.push({ id: stream.id, source: { ...stream.source }, target: { ...stream.target } });
    }
  }
  if (!structural) return { ok: false, canRun: false, issues };
  if (!raw.units.length) add('units', 'EMPTY_PROJECT', 'The flowsheet is empty. Add feeds, equipment and products, then connect the streams.');
  for (const unit of raw.units) for (const port of [...PORTS[unit.type].inputs, ...PORTS[unit.type].outputs])
    if (!(unit.type === 'absorption_column' && ['in3', 'in4', 'in5', 'in6'].includes(port)))
    if (!occupied.has(`${unit.id}:${port}`)) add(`units.${unit.id}.ports.${port}`, 'UNCONNECTED_PORT', `${PORT_LABELS[port]} (${port}) is unconnected. Connect it to ${PORTS[unit.type].inputs.includes(port) ? 'an upstream unit outlet' : 'a downstream unit inlet or product'}.`, { unitId: unit.id });
  if (!raw.units.some((u) => u.type === 'feed')) add('units', 'MISSING_FEED', 'The flowsheet needs at least one feed. Add one and specify temperature, absolute pressure, flow and composition.');
  if (!raw.units.some((u) => u.type === 'product')) add('units', 'MISSING_PRODUCT', 'The flowsheet needs at least one product. Add one and connect an upstream outlet.');
  const degree = new Map([...predecessors].map(([id, list]) => [id, list.length]));
  const queue = [...degree].filter(([, n]) => n === 0).map(([id]) => id);
  const ordered = [];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]; ordered.push(id);
    for (const next of successors.get(id)) { degree.set(next, degree.get(next) - 1); if (degree.get(next) === 0) queue.push(next); }
  }
  if (ordered.length !== raw.units.length) {
    const cycle = firstDirectedCycle(raw.units, raw.streams.filter(s => byId.get(s.target.unitId).type !== 'recycle'));
    const tags = [...cycle.unitIds, cycle.unitIds[0]].map(id => byId.get(id).tag);
    add('streams', 'CYCLE_UNSUPPORTED', `A loop without a recycle unit was found: ${tags.join(' → ')}. Insert a recycle unit in this return path.`, cycle);
  }
  // Pressure belongs to each material stream: exchanger sides have independent pressures.
  const pressures = new Map();
  for (const id of ordered) {
    const unit = byId.get(id);
    const inbound = raw.streams.filter((s) => s.target.unitId === id);
    const outbound = raw.streams.filter((s) => s.source.unitId === id);
    if (unit.type === 'feed') { for (const stream of outbound) if (finite(unit.spec.pressurePa)) pressures.set(stream.id, unit.spec.pressurePa); continue; }
    if (unit.type === 'recycle') { for (const stream of outbound) if (finite(unit.spec.initial?.pressurePa)) pressures.set(stream.id, unit.spec.initial.pressurePa); continue; }
    if (['distillation_column', 'absorption_column'].includes(unit.type)) {
      for (const stream of outbound) pressures.set(stream.id, unit.spec.topPressurePa + (stream.source.port === 'bottoms' ? unit.spec.pressureDropPa : 0));
      continue;
    }
    if (unit.type === 'three_phase_separator' && unit.spec.mode === 'temperature-pressure') {
      for (const stream of outbound) pressures.set(stream.id, unit.spec.pressurePa);
      continue;
    }
    if (unit.type === 'heat_exchanger') {
      for (const side of ['hot', 'cold']) {
        const inlet = inbound.find((s) => s.target.port === `${side}_in`);
        const outlet = outbound.find((s) => s.source.port === `${side}_out`);
        const pressure = pressures.get(inlet?.id), drop = unit.spec[`${side}PressureDropPa`];
        if (!finite(pressure) || !finite(drop)) continue;
        if (pressure - drop <= 0) add(`units.${id}.spec.${side}PressureDropPa`, 'NONPOSITIVE_PRESSURE', `${side === 'hot' ? 'Hot-side' : 'Cold-side'} pressure drop ${drop} Pa must be less than inlet absolute pressure ${pressure} Pa to keep outlet pressure positive.`, { unitId: id });
        if (outlet) pressures.set(outlet.id, pressure - drop);
      }
      continue;
    }
    const incoming = inbound.map((s) => pressures.get(s.id));
    if (!incoming.length || incoming.some((v) => !finite(v))) continue;
    let pressure = Math.min(...incoming);
    if (unit.type === 'pump') {
      const outlet = unit.spec.mode === 'outlet_pressure' ? unit.spec.outletPressurePa : pressure + unit.spec.pressureIncreasePa;
      if (finite(outlet) && outlet <= pressure) add(`units.${id}.spec.outletPressurePa`, 'PUMP_PRESSURE', `Pump outlet absolute pressure ${outlet} Pa must exceed inlet absolute pressure ${pressure} Pa. Increase the outlet pressure or pressure rise.`, { unitId: id });
      pressure = outlet;
    }
    if (['compressor', 'expander'].includes(unit.type)) {
      const outlet = unit.spec.outletPressurePa;
      if (finite(outlet) && (unit.type === 'compressor' ? outlet <= pressure : outlet >= pressure))
        add(`units.${id}.spec.outletPressurePa`, 'GAS_MACHINE_PRESSURE', `${unit.type === 'compressor' ? 'Compressor outlet absolute pressure must exceed' : 'Expander outlet absolute pressure must be below'} inlet absolute pressure ${pressure} Pa.`, { unitId: id });
      pressure = outlet;
    }
    if (unit.type === 'valve') {
      const key = unit.spec.mode === 'outlet_pressure' ? 'outletPressurePa' : 'pressureDropPa';
      const outlet = key === 'outletPressurePa' ? unit.spec.outletPressurePa : pressure - unit.spec.pressureDropPa;
      if (finite(outlet) && (outlet <= 0 || outlet >= pressure)) add(`units.${id}.spec.${key}`, 'VALVE_PRESSURE', `Valve outlet absolute pressure ${outlet} Pa must be positive and below inlet pressure ${pressure} Pa. Change the outlet pressure or pressure drop.`, { unitId: id });
      pressure = outlet;
    }
    if (['heater', 'conversion_reactor', 'pfr', 'cstr', 'equilibrium_reactor', 'gibbs_reactor'].includes(unit.type) && finite(unit.spec.pressureDropPa)) {
      pressure -= unit.spec.pressureDropPa;
      if (pressure <= 0) add(`units.${id}.spec.pressureDropPa`, 'NONPOSITIVE_PRESSURE', `Pressure drop ${unit.spec.pressureDropPa} Pa must be less than inlet absolute pressure ${pressure + unit.spec.pressureDropPa} Pa to keep outlet pressure positive.`, { unitId: id });
    }
    for (const stream of outbound) pressures.set(stream.id, pressure);
  }
  const modelCompounds = [...raw.compounds].sort();
  if (raw.propertyMethod === 'peng-robinson') for (const issue of prSpecifiedTemperatureIssues(raw))
    add(issue.path, issue.code, issue.message, { unitId: issue.unitId });
  if (raw.propertyMethod === 'nrtl' && !issues.length) for (const issue of nrtlSpecifiedTemperatureIssues(raw))
    add(issue.path, issue.code, issue.message, { unitId: issue.unitId });
  for (const unit of modelUnits) if (unit.spec.initialEstimates) for (const key of ['phase1Composition', 'phase2Composition']) {
    const rows = unit.spec.initialEstimates[key];
    if (Array.isArray(rows) && rows.every(Array.isArray)) unit.spec.initialEstimates[key] = rows.map(row => modelCompounds.map(compound => row[raw.compounds.indexOf(compound)]));
  }
  const model = { schemaVersion: 3, propertyMethod: raw.propertyMethod, compounds: modelCompounds,
    ...(['nrtl', 'peng-robinson'].includes(raw.propertyMethod) && thermo ? { thermo } : {}),
    ...(Array.isArray(raw.reactions) && raw.reactions.length ? { reactions: structuredClone(raw.reactions)
      .map(reaction => ['kinetic-expression', 'catalytic-expression'].includes(reaction.type) && !issues.length ? { ...reaction, ...nativeKineticParameters(reaction) } : reaction)
      .sort((a, b) => a.id.localeCompare(b.id)) } : {}),
    ...(Array.isArray(raw.reactionSets) && raw.reactionSets.length ? { reactionSets: structuredClone(raw.reactionSets).sort((a, b) => a.id.localeCompare(b.id)) } : {}),
    units: modelUnits.sort((a, b) => a.id.localeCompare(b.id)), streams: modelStreams.sort((a, b) => a.id.localeCompare(b.id)) };
  const physicalFingerprint = createHash('sha256').update(JSON.stringify(canonical(model))).digest('hex');
  return { ok: true, project: structuredClone(raw), issues, canRun: issues.length === 0, model, physicalFingerprint };
}

export function createTemplate(name = 'blank') {
  const project = { schemaVersion: 3, name: 'Untitled flowsheet', propertyMethod: 'water-steam', compounds: ['Water'], units: [], streams: [] };
  const unit = (id, tag, type, x, y, spec, provenance) => ({ id, tag, type, x, y, spec, ...(provenance ? { provenance } : {}) });
  const stream = (id, sourceId, sourcePort, targetId, targetPort) => ({ id, tag: id.toUpperCase(), source: { unitId: sourceId, port: sourcePort }, target: { unitId: targetId, port: targetPort }, waypoints: [] });
  if (name === 'precooling-alkanes' || name === 'precooling-lpg') {
    const lpg = name === 'precooling-lpg', compounds = lpg ? ['Ethane', 'Propane', 'n-Butane'] : ['n-Pentane', 'n-Hexane', 'n-Heptane'];
    const fractions = lpg ? [0.12633449269693367, 0.3242170724439267, 0.5494484348591395] : [0.2491419622128877, 0.34717447288231795, 0.40368356490479435];
    const pressure = lpg ? 1500000 : 101325;
    return { ...project, name: lpg ? 'Hot LPG feed · Explicit precooling' : 'Hot alkane feed · Explicit precooling', propertyMethod: 'peng-robinson', compounds,
      units: [unit('feed', 'F-101', 'feed', 160, 280, { temperatureK: lpg ? 420 : 415, pressurePa: pressure, massFlowKgPerS: lpg ? 4.7602265 : 8.687671, massFractions: Object.fromEntries(compounds.map((id, index) => [id, fractions[index]])) }),
        unit('cooler', 'E-101', 'heater', 370, 280, { mode: 'outlet_temperature', outletTemperatureK: lpg ? 350 : 385, pressureDropPa: 0 }),
        unit('column', 'T-101', 'distillation_column', 580, 280, { stageCount: lpg ? 14 : 18, feedStage: lpg ? 7 : 9, refluxRatio: lpg ? 2 : 2.5, bottomsMolarFlowMolPerS: lpg ? 55 : 60, topPressurePa: pressure, pressureDropPa: lpg ? 100000 : 0, maximumIterations: 300, solvingMethod: 'bubble-point' }),
        unit('distillate', 'P-D', 'product', 810, 180, {}), unit('bottoms', 'P-B', 'product', 810, 400, {})],
      streams: [stream('hot-feed', 'feed', 'out', 'cooler', 'in'), stream('s1', 'cooler', 'out', 'column', 'in'), stream('s2', 'column', 'distillate', 'distillate', 'in'), stream('s3', 'column', 'bottoms', 'bottoms', 'in')] };
  }
  if (name === 'blank') return project;
  if (name === 'distillation-recycle') {
    const train = createTemplate('distillation-train');
    train.name = 'Methanol / water distillation recycle';
    const recycle = train.units.find(u => u.id === 'feed-b');
    Object.assign(recycle, { tag: 'RC-101', type: 'recycle', x: 280, y: 650 });
    recycle.spec = { maximumIterations: 100, temperatureToleranceK: 1e-6, pressureTolerancePa: .01,
      massFlowToleranceKgPerS: 1e-9, initial: { temperatureK: 300, pressurePa: 101325,
        massFlowKgPerS: .07, massFractions: { Methanol: .98, Water: .02 } } };
    train.units = train.units.filter(u => u.id !== 'sample');
    train.units.find(u => u.id === 'splitter').spec.splitFraction = .95;
    train.units.find(u => u.id === 'column').spec.bottomsMolarFlowMolPerS = 60;
    const returnStream = train.streams.find(s => s.id === 'sample-product');
    returnStream.tag = 'RECYCLE'; returnStream.target = { unitId: 'feed-b', port: 'in' };
    returnStream.waypoints = [{ x: 1760, y: 700 }, { x: 120, y: 700 }, { x: 120, y: 650 }];
    return train;
  }
  if (name === 'distillation-train') {
    project.name = 'Methanol / water distillation train'; project.propertyMethod = 'nrtl'; project.compounds = ['Methanol', 'Water'];
    project.thermo = createNrtlThermo(project.compounds);
    const source = 'Illustrative steady-state specifications; native NRTL coefficients, not an experimentally validated process design';
    const feed = { temperatureK: 300, pressurePa: 101325, massFractions: { Methanol: .5, Water: .5 } };
    const cooler = { mode: 'outlet_temperature', outletTemperatureK: 300, pressureDropPa: 0 };
    project.units = [
      unit('feed-a', 'F-101', 'feed', 100, 180, { ...feed, massFlowKgPerS: 2.5633488 }, source),
      unit('feed-b', 'F-102', 'feed', 100, 420, { ...structuredClone(feed), massFlowKgPerS: .6408372 }, source),
      unit('mixer', 'M-101', 'mixer', 330, 300, { pressureBehavior: 'minimum' }, source),
      unit('pump', 'P-101', 'pump', 540, 300, { mode: 'outlet_pressure', outletPressurePa: 200000, efficiencyPercent: 75 }, source),
      unit('preheater', 'E-101', 'heater', 750, 300, { mode: 'outlet_temperature', outletTemperatureK: 320, pressureDropPa: 0 }, source),
      unit('valve', 'TV-101', 'valve', 960, 300, { mode: 'outlet_pressure', outletPressurePa: 101325 }, source),
      unit('column', 'T-101', 'distillation_column', 1200, 300, { stageCount: 20, feedStage: 10, refluxRatio: 2, bottomsMolarFlowMolPerS: 75, topPressurePa: 101325, pressureDropPa: 0, maximumIterations: 100, solvingMethod: 'bubble-point' }, source),
      unit('top-cooler', 'E-102', 'heater', 1430, 150, structuredClone(cooler), source),
      unit('bottom-cooler', 'E-103', 'heater', 1430, 520, structuredClone(cooler), source),
      unit('splitter', 'SP-101', 'splitter', 1650, 150, { splitFraction: .8 }, source),
      unit('distillate', 'DISTILLATE', 'product', 1870, 80, {}),
      unit('sample', 'SAMPLE', 'product', 1870, 300, {}),
      unit('bottoms', 'BOTTOMS', 'product', 1650, 520, {}),
    ];
    project.streams = [stream('a', 'feed-a', 'out', 'mixer', 'in1'), stream('b', 'feed-b', 'out', 'mixer', 'in2'),
      stream('mixed', 'mixer', 'out', 'pump', 'in'), stream('pressurized', 'pump', 'out', 'preheater', 'in'),
      stream('heated', 'preheater', 'out', 'valve', 'in'), stream('column-feed', 'valve', 'out', 'column', 'in'),
      stream('top', 'column', 'distillate', 'top-cooler', 'in'), stream('bottom', 'column', 'bottoms', 'bottom-cooler', 'in'),
      stream('cooled-top', 'top-cooler', 'out', 'splitter', 'in'), stream('main-product', 'splitter', 'out1', 'distillate', 'in'),
      stream('sample-product', 'splitter', 'out2', 'sample', 'in'), stream('cooled-bottom', 'bottom-cooler', 'out', 'bottoms', 'in')];
    return project;
  }
  if (name === 'solids') {
    project.name = 'Calcite slurry separation'; project.propertyMethod = 'suspended-solids'; project.compounds = ['Water', 'Calcium Carbonate (Calcite)'];
    const source = 'Educational mechanical separation: 1 kg/s, 20 wt% pre-existing calcite particles in water at 298.15 K and 1 atm. No dissolution, precipitation or electrolyte equilibrium.';
    project.provenance = { template: source };
    project.units = [unit('feed', 'SLURRY', 'feed', 180, 300, { temperatureK: 298.15, pressurePa: 101325, massFlowKgPerS: 1,
      massFractions: { Water: .8, 'Calcium Carbonate (Calcite)': .2 } }, source),
      unit('separator', 'SS-101', 'solids_separator', 500, 300, { solidRecoveryPercent: 95, liquidRecoveryPercent: 90 }, source),
      unit('fluid', 'FLUID', 'product', 840, 200, {}), unit('cake', 'WET-SOLIDS', 'product', 840, 440, {})];
    project.streams = [stream('slurry', 'feed', 'out', 'separator', 'in'), stream('fluid_out', 'separator', 'fluid', 'fluid', 'in'), stream('cake_out', 'separator', 'solids', 'cake', 'in')];
    return project;
  }
  if (name === 'distillation') {
    project.name = 'Water–ethanol distillation'; project.propertyMethod = 'nrtl'; project.compounds = ['Water', 'Ethanol'];
    project.thermo = structuredClone(DEFAULT_M2_INPUT.thermo);
    const source = 'DWSIM 20-stage water/ethanol reference; 50 mol/s of each compound at 300 K';
    project.units = [
      unit('feed', 'F-101', 'feed', 150, 300, { temperatureK: 300, pressurePa: 101325, massFlowKgPerS: 3.204186, massFractions: { Water: .900764 / 3.204186, Ethanol: 2.303422 / 3.204186 } }, source),
      unit('column', 'T-101', 'distillation_column', 480, 300, { stageCount: 20, feedStage: 10, refluxRatio: 2, bottomsMolarFlowMolPerS: 75, topPressurePa: 101325, pressureDropPa: 0, maximumIterations: 100, solvingMethod: 'bubble-point' }, source),
      unit('distillate', 'DISTILLATE', 'product', 850, 150, {}), unit('bottoms', 'BOTTOMS', 'product', 850, 470, {}),
    ];
    project.streams = [stream('s1', 'feed', 'out', 'column', 'in'), stream('s2', 'column', 'distillate', 'distillate', 'in'), stream('s3', 'column', 'bottoms', 'bottoms', 'in')];
    return project;
  }
  if (name === 'compressor' || name === 'expander') {
    const compressing = name === 'compressor';
    project.name = compressing ? 'Methane compression' : 'Methane expansion';
    project.propertyMethod = 'peng-robinson'; project.compounds = ['Methane'];
    const source = 'Illustrative gas-machine assumptions; specified outlet pressure and 75% isentropic efficiency';
    project.units = [unit('feed', 'F-101', 'feed', 150, 280, { temperatureK: compressing ? 300 : 400, pressurePa: compressing ? 100000 : 1000000, massFlowKgPerS: 1, massFractions: { Methane: 1 } }, source),
      unit(name, compressing ? 'K-101' : 'EXP-101', name, 480, 280, { outletPressurePa: compressing ? 500000 : 200000, efficiencyPercent: 75 }, source),
      unit('product', 'PRODUCT', 'product', 830, 280, {})];
    project.streams = [stream('s1', 'feed', 'out', name, 'in'), stream('s2', name, 'out', 'product', 'in')];
    return project;
  }
  if (name === 'recycle') {
    project.name = 'Water recycle with an explicit tear';
    project.units = [
      unit('feed', 'F-101', 'feed', 100, 220, { temperatureK: 300, pressurePa: 200000, massFlowKgPerS: 1, massFractions: { Water: 1 } }),
      unit('mixer', 'M-101', 'mixer', 370, 250, { pressureBehavior: 'minimum' }),
      unit('splitter', 'SPL-101', 'splitter', 640, 250, { splitFraction: 0.5 }),
      unit('product', 'PRODUCT', 'product', 930, 150, {}),
      unit('recycle', 'RCY-101', 'recycle', 480, 500, { initial: { temperatureK: 300, pressurePa: 200000, massFlowKgPerS: 0.2, massFractions: { Water: 1 } },
        maximumIterations: 100, temperatureToleranceK: 0.001, pressureTolerancePa: 0.1, massFlowToleranceKgPerS: 1e-7 }),
    ];
    project.streams = [stream('fresh', 'feed', 'out', 'mixer', 'in1'), stream('mixed', 'mixer', 'out', 'splitter', 'in'),
      stream('product_stream', 'splitter', 'out1', 'product', 'in'), stream('return_in', 'splitter', 'out2', 'recycle', 'in'), stream('return_out', 'recycle', 'out', 'mixer', 'in2')];
    project.provenance = { template: 'Design assumptions: fresh feed 1 kg/s, 50% product split; expected recycle 1 kg/s, initialized at 0.2 kg/s' };
    return project;
  }
  if (name === 'student-thermal-train') {
    project.name = 'Water thermal train · 10 process blocks';
    const source = 'Illustrative student benchmark: pure water, 1 kg/s per feed; 20 kW heat recovery, specified temperature conditioning and two product branches. Equipment count excludes feeds and products.';
    project.provenance = { template: source, propertyMethod: 'Steam Tables / IAPWS-IF97 for pure water' };
    const heating = temperature => ({ mode: 'outlet_temperature', outletTemperatureK: temperature, pressureDropPa: 0 });
    const pumping = { mode: 'outlet_pressure', outletPressurePa: 600000, efficiencyPercent: 75 };
    project.units = [
      unit('feed', 'F-101', 'feed', 120, 300, { temperatureK: 298.15, pressurePa: 200000, massFlowKgPerS: 1, massFractions: { Water: 1 } }, source),
      unit('pump', 'P-101', 'pump', 320, 300, pumping, source),
      unit('preheater', 'E-101', 'heater', 520, 300, heating(330), source),
      unit('exchanger', 'HX-101', 'heat_exchanger', 740, 300, { mode: 'heat_duty', heatDutyW: 20000, hotPressureDropPa: 0, coldPressureDropPa: 0 }, source),
      unit('cold_feed', 'F-102', 'feed', 960, 550, { temperatureK: 290, pressurePa: 600000, massFlowKgPerS: 1, massFractions: { Water: 1 } }, source),
      unit('cold_product', 'P-COLD', 'product', 520, 550, {}),
      unit('heater', 'E-102', 'heater', 960, 300, heating(350), source),
      unit('valve', 'V-101', 'valve', 1160, 300, { mode: 'outlet_pressure', outletPressurePa: 400000 }, source),
      unit('trim_heater', 'E-103', 'heater', 1360, 300, heating(365), source),
      unit('splitter', 'S-101', 'splitter', 1560, 300, { splitFraction: .6 }, source),
      unit('cooler1', 'E-104', 'heater', 1780, 160, heating(320), source),
      unit('product_pump', 'P-102', 'pump', 2000, 160, { ...pumping }, source),
      unit('product1', 'PRODUCT-1', 'product', 2220, 160, {}),
      unit('cooler2', 'E-105', 'heater', 1780, 420, heating(300), source),
      unit('product2', 'PRODUCT-2', 'product', 2000, 420, {}),
    ];
    project.streams = [stream('s1', 'feed', 'out', 'pump', 'in'), stream('s2', 'pump', 'out', 'preheater', 'in'),
      stream('s3', 'preheater', 'out', 'exchanger', 'hot_in'), stream('s4', 'exchanger', 'hot_out', 'heater', 'in'),
      stream('cold_in', 'cold_feed', 'out', 'exchanger', 'cold_in'), stream('cold_out', 'exchanger', 'cold_out', 'cold_product', 'in'),
      stream('s5', 'heater', 'out', 'valve', 'in'), stream('s6', 'valve', 'out', 'trim_heater', 'in'), stream('s7', 'trim_heater', 'out', 'splitter', 'in'),
      stream('s8', 'splitter', 'out1', 'cooler1', 'in'), stream('s9', 'cooler1', 'out', 'product_pump', 'in'), stream('s10', 'product_pump', 'out', 'product1', 'in'),
      stream('s11', 'splitter', 'out2', 'cooler2', 'in'), stream('s12', 'cooler2', 'out', 'product2', 'in')];
    return project;
  }
  if (name === 'splitter') {
    project.name = 'Two-outlet material split';
    const source = 'Design assumptions: 1 kg/s pure water at 300 K and 200 kPa; outlet 1 fraction 0.25';
    project.units = [
      unit('feed', 'F-101', 'feed', 150, 300, { temperatureK: 300, pressurePa: 200000, massFlowKgPerS: 1, massFractions: { Water: 1 } }, source),
      unit('splitter', 'SPL-101', 'splitter', 480, 300, { splitFraction: 0.25 }, source),
      unit('product1', 'OUT-1', 'product', 820, 170, {}), unit('product2', 'OUT-2', 'product', 820, 430, {}),
    ];
    project.streams = [stream('s1', 'feed', 'out', 'splitter', 'in'), stream('s2', 'splitter', 'out1', 'product1', 'in'), stream('s3', 'splitter', 'out2', 'product2', 'in')];
    return project;
  }
  if (name === 'm1') {
    project.name = 'Water heating';
    const source = 'examples/base-60C.json; task_01_regression_assumption';
    project.units = [unit('feed', 'F-101', 'feed', 130, 250, { temperatureK: 298.15, pressurePa: 200000, massFlowKgPerS: 1000 / 3600, massFractions: { Water: 1 } }, source),
      unit('heater', 'E-101', 'heater', 420, 250, { mode: 'outlet_temperature', outletTemperatureK: 333.15, pressureDropPa: 0 }, source),
      unit('product', 'P-101', 'product', 730, 250, {})];
    project.streams = [stream('s1', 'feed', 'out', 'heater', 'in'), stream('s2', 'heater', 'out', 'product', 'in')];
    return project;
  }
  if (name === 'methane-reforming') {
    project.name = 'Methane conversion design example';
    project.propertyMethod = 'peng-robinson';
    project.compounds = ['Methane', 'Water', 'Carbon dioxide', 'Hydrogen'];
    // Local DWSIM ChemSep database molecular weights in kg/kmol, converted to kg/mol.
    const methaneMass = 2 * 16.04246 / 1000, waterMass = 6 * 18.01528 / 1000;
    const totalMass = methaneMass + waterMass;
    const source = 'Design assumptions: 2 mol/s Methane and 6 mol/s Water converted using local chemsep1.xml molecular weights 16.04246 and 18.01528 kg/kmol; engine integration, stoichiometry and native reopen verified in docs/THERMO_REACTION_VALIDATION.md';
    project.provenance = { propertyMethod: 'DWSIM default Peng–Robinson binary parameters; engineering validation pending', feed: source };
    project.units = [
      unit('feed', 'F-101', 'feed', 150, 300, { temperatureK: 1000, pressurePa: 101325, massFlowKgPerS: totalMass,
        massFractions: { Methane: methaneMass / totalMass, Water: waterMass / totalMass, 'Carbon dioxide': 0, Hydrogen: 0 } }, source),
      unit('reactor', 'R-101', 'conversion_reactor', 500, 300, { mode: 'isothermal', conversionPercent: 50, pressureDropPa: 0 },
        'Fixed gas-phase overall reaction CH4 + 2 H2O -> CO2 + 4 H2; 50% methane conversion is a design assumption, not predicted kinetics or equilibrium'),
      unit('vapor', 'VAPOR', 'product', 850, 140, {}), unit('liquid', 'LIQUID', 'product', 850, 480, {}),
    ];
    project.streams = [stream('s1', 'feed', 'out', 'reactor', 'in'), stream('s2', 'reactor', 'vapor', 'vapor', 'in'),
      stream('s3', 'reactor', 'liquid', 'liquid', 'in')];
    return project;
  }
  if (name === 'gas-flash' || name === 'gas-flash-two-phase') {
    project.name = name === 'gas-flash' ? 'Hydrocarbon throttling and flash separation' : 'Two-phase hydrocarbon throttling and flash';
    project.propertyMethod = 'peng-robinson';
    project.compounds = ['Methane', 'Ethane', 'Propane', 'N-butane'];
    const source = 'Illustrative design assumptions; DWSIM default Peng–Robinson binary parameters; integration and conservation verified in docs/THERMO_REACTION_VALIDATION.md; experimental property accuracy not validated';
    project.provenance = { propertyMethod: source };
    project.units = [
      unit('feed', 'F-101', 'feed', 120, 300, { temperatureK: name === 'gas-flash' ? 300 : 230, pressurePa: 5000000, massFlowKgPerS: 1,
        massFractions: { Methane: 0.6, Ethane: 0.15, Propane: 0.15, 'N-butane': 0.1 } }, source),
      unit('valve', 'TV-101', 'valve', 390, 300, { mode: 'outlet_pressure', outletPressurePa: 1000000 }, source),
      unit('flash', 'V-101', 'flash', 680, 300, { mode: 'equilibrium' }, source),
      unit('vapor', 'VAPOR', 'product', 960, 140, {}), unit('liquid', 'LIQUID', 'product', 960, 480, {}),
    ];
    project.streams = [stream('s1', 'feed', 'out', 'valve', 'in'), stream('s2', 'valve', 'out', 'flash', 'in'),
      stream('s3', 'flash', 'vapor', 'vapor', 'in'), stream('s4', 'flash', 'liquid', 'liquid', 'in')];
    return project;
  }
  if (name === 'heat-exchanger') {
    project.name = 'Two-stream water heat recovery';
    const source = 'Illustrative water heat recovery: specified 50 kW exchange, not exchanger sizing';
    project.units = [
      unit('hot_feed', 'HOT-FEED', 'feed', 130, 180, { temperatureK: 370, pressurePa: 300000, massFlowKgPerS: 1, massFractions: { Water: 1 } }, source),
      { ...unit('cold_feed', 'COLD-FEED', 'feed', 850, 420, { temperatureK: 300, pressurePa: 300000, massFlowKgPerS: 1, massFractions: { Water: 1 } }, source), rotation: 180 },
      unit('exchanger', 'HX-101', 'heat_exchanger', 490, 300, { mode: 'heat_duty', heatDutyW: 50000, hotPressureDropPa: 0, coldPressureDropPa: 0 }, source),
      unit('hot_product', 'HOT-OUT', 'product', 850, 180, {}),
      { ...unit('cold_product', 'COLD-OUT', 'product', 130, 420, {}), rotation: 180 },
    ];
    project.streams = [stream('hot_in', 'hot_feed', 'out', 'exchanger', 'hot_in'), stream('cold_in', 'cold_feed', 'out', 'exchanger', 'cold_in'),
      stream('hot_out', 'exchanger', 'hot_out', 'hot_product', 'in'), stream('cold_out', 'exchanger', 'cold_out', 'cold_product', 'in')];
    const lanes = {
      hot_in: [{ x: 400, y: 180 }, { x: 400, y: 280 }],
      hot_out: [{ x: 580, y: 280 }, { x: 580, y: 180 }],
      cold_in: [{ x: 580, y: 420 }, { x: 580, y: 320 }],
      cold_out: [{ x: 400, y: 320 }, { x: 400, y: 420 }],
    };
    for (const edge of project.streams) edge.waypoints = lanes[edge.id];
    return project;
  }
  if (name === 'pump-valve-flash') {
    const expanded = createTemplate('pump-flash');
    expanded.name = 'Pumping, heating and throttled flash separation';
    expanded.units.find((u) => u.type === 'pump').spec.outletPressurePa = 300000;
    expanded.units.find((u) => u.type === 'heater').spec.outletTemperatureK = 390;
    expanded.units.find((u) => u.type === 'flash').x = 1050;
    for (const product of expanded.units.filter((u) => u.type === 'product')) product.x = 1290;
    expanded.units.splice(3, 0, unit('valve', 'TV-101', 'valve', 810, 280, { mode: 'outlet_pressure', outletPressurePa: 101325 },
      'Illustrative adiabatic throttling specification; not a valve sizing calculation'));
    expanded.streams.find((s) => s.id === 's3').target = { unitId: 'valve', port: 'in' };
    expanded.streams.push(stream('s6', 'valve', 'out', 'flash', 'in'));
    return expanded;
  }
  if (name === 'pump-flash') {
    project.name = 'Feed pumping and flash separation';
    project.propertyMethod = 'nrtl'; project.compounds = ['Water', 'Ethanol'];
    project.thermo = structuredClone(DEFAULT_M2_INPUT.thermo);
    const source = 'Illustrative design assumptions; user should specify actual operating conditions';
    project.units = [
      unit('feed', 'F-101', 'feed', 120, 280, { temperatureK: 300, pressurePa: 101325, massFlowKgPerS: 1, massFractions: { Water: 0.5, Ethanol: 0.5 } }, source),
      unit('pump', 'P-101', 'pump', 350, 280, { mode: 'outlet_pressure', outletPressurePa: 200000, efficiencyPercent: 75 }, source),
      unit('heater', 'E-101', 'heater', 580, 280, { mode: 'outlet_temperature', outletTemperatureK: 380, pressureDropPa: 0 }, source),
      unit('flash', 'V-101', 'flash', 810, 280, { mode: 'equilibrium' }, source),
      unit('vapor', 'VAPOR', 'product', 1050, 120, {}),
      unit('liquid', 'LIQUID', 'product', 1050, 460, {}),
    ];
    project.streams = [stream('s1', 'feed', 'out', 'pump', 'in'), stream('s2', 'pump', 'out', 'heater', 'in'),
      stream('s3', 'heater', 'out', 'flash', 'in'), stream('s4', 'flash', 'vapor', 'vapor', 'in'), stream('s5', 'flash', 'liquid', 'liquid', 'in')];
    return project;
  }
  if (name !== 'm2') throw new Error(`Unknown template: ${name}`);
  const original = structuredClone(DEFAULT_M2_INPUT);
  project.name = 'Water–ethanol flash'; project.propertyMethod = 'nrtl'; project.compounds = ['Water', 'Ethanol']; project.thermo = original.thermo;
  project.provenance = { propertyMethod: original.propertyMethodSource, template: original.templateId };
  project.units = original.feeds.map((f, i) => unit(f.id, `F-10${i + 1}`, 'feed', 150, 180 + i * 250,
    { temperatureK: f.temperature.value, pressurePa: f.pressure.value, massFlowKgPerS: f.massFlow.value, massFractions: f.composition.components },
    { temperatureK: f.temperature.source, pressurePa: f.pressure.source, massFlowKgPerS: f.massFlow.source, massFractions: f.composition.source }));
  project.units.push(unit('mixer', 'M-101', 'mixer', 430, 300, { pressureBehavior: 'minimum' }, original.mixer.source),
    unit('heater', 'E-101', 'heater', 680, 300, { mode: 'outlet_temperature', outletTemperatureK: original.heater.outletTemperature.value, pressureDropPa: original.heater.pressureDrop.value }, original.heater.source),
    unit('flash', 'V-101', 'flash', 950, 300, { mode: 'equilibrium' }, original.separator.source),
    unit('vapor', 'VAPOR', 'product', 1200, 140, {}), unit('liquid', 'LIQUID', 'product', 1200, 500, {}));
  project.streams = [stream('s1', 'feedA', 'out', 'mixer', 'in1'), stream('s2', 'feedB', 'out', 'mixer', 'in2'),
    stream('s3', 'mixer', 'out', 'heater', 'in'), stream('s4', 'heater', 'out', 'flash', 'in'), stream('s5', 'flash', 'vapor', 'vapor', 'in'), stream('s6', 'flash', 'liquid', 'liquid', 'in')];
  return project;
}
