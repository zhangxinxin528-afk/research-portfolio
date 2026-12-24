import { DEFAULT_REACTION, KNOWN_ELEMENTS, reactionElements } from './reaction.js';
import { NRTL_FIELDS } from './nrtl.js';
import { nrtlReadbackTemperatureIssues } from './nrtl-domain.js';
import { prPairKey } from './pr.js';
import { compileRateExpression, emitNativeRateExpression, RateExpressionError, computedTemperatureInRange } from './rate-expression.js';
import { compileNrtl } from '../numerics/nrtl.js';
import { compileOriginalUnifac } from '../numerics/unifac.js';
import { getUnifacParameterData } from '../catalog/native-unifac.js';
import { getFullNativeCompound } from '../catalog/full-native-catalog.js';
import { EQUILIBRIUM_STANDARD_PRESSURE_PA, equilibriumLogQuotient, gibbsStationarityResiduals } from './equilibrium.js';
import { M2_TOLERANCES as T, m2Comparison, summarizeM2Checks } from '../m2/checks.js';

// Reopened vessel outlets use a pressure/enthalpy flash. DWSIM's default PH
// tolerance is 1e-4; the 360 K reference liquid changes VF by 3.11e-5 on reopen.
// The original separator's pure-outlet check below retains the tighter 1e-5.
const REOPEN_PHASE = { atol: 1e-4, rtol: 1e-5 };
// No molar-flow entry exists in T. Use the same numerical bounds as its
// mass-flow check, expressed here in mol/s; do not relax them for reactions.
const MOLAR_FLOW = { ...T.massFlowKgPerS };
// Independently qualify chemical equilibrium from actual outputs, rather
// than inheriting the native solver's looser default stopping criterion.
const EQUILIBRIUM_LOG = { atol: 1e-6, rtol: 0 };
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const sum = (values) => values.every(finite) ? values.reduce((a, b) => a + b, 0) : null;
const energy = (s) => !finite(s?.massFlowKgPerS) ? null : Math.abs(s.massFlowKgPerS) <= 1e-12 ? 0
  : finite(s.enthalpyKJPerKg) ? s.massFlowKgPerS * s.enthalpyKJPerKg : null;
const component = (s, c) => !finite(s?.massFlowKgPerS) ? null : Math.abs(s.massFlowKgPerS) <= 1e-12 ? 0
  : finite(s.massFractions?.[c]) ? s.massFlowKgPerS * s.massFractions[c] : null;
const molarComponent = (s, c) => !finite(s?.massFlowKgPerS) ? null : Math.abs(s.massFlowKgPerS) <= 1e-12 ? 0
  : finite(s.composition?.[c]?.molarFlowMolPerS) ? s.composition[c].molarFlowMolPerS : null;

export function checkGenericRun(model, result) {
  const checks = [], reactionPersistenceChanges = [];
  const cmp = (name, actual, expected, tolerance) => checks.push(m2Comparison(name, actual, expected, tolerance, 'DWSIM object readback'));
  const exact = (name, actual, expected) => checks.push({ name, actual: actual ?? null, expected,
    status: actual === undefined ? 'UNAVAILABLE' : actual === expected ? 'PASS' : 'FAIL' });
  const rb = result?.readback ?? {}, before = result?.inputReadback ?? {}, reopened = result?.reopen?.readback ?? {};
  exact('native.reopen', result?.reopen?.ok, true);
  exact('thermo.propertyMethod', before.thermo?.propertyMethod, model.propertyMethod);
  if (model.propertyMethod === 'suspended-solids') {
    for (const [label, thermo] of [['input', before.thermo], ['solved', rb.thermo], ['reopen', reopened.thermo]]) {
      exact(`thermo.${label}.forcedSolids`, thermo?.forcedSolids?.join('|'), 'Calcium Carbonate (Calcite)');
      exact(`thermo.${label}.solidEnthalpyUsesCp`, thermo?.solidEnthalpyUsesCp, true);
    }
  }
  if (model.propertyMethod === 'peng-robinson') {
    exact('thermo.reopen.propertyMethod', reopened.thermo?.propertyMethod, model.propertyMethod);
    for (const [i, first] of model.compounds.entries()) for (const second of model.compounds.slice(i + 1)) {
      const pair = (thermo) => thermo?.binaryInteractions?.find(p => p.compound1 === first && p.compound2 === second || p.compound1 === second && p.compound2 === first);
      const original = pair(before.thermo), solved = pair(rb.thermo), restored = pair(reopened.thermo);
      const key = `thermo.${first}.${second}`;
      exact(`${key}.available`, finite(original?.kij), true);
      cmp(`${key}.solved.kij`, solved?.kij, original?.kij, T.thermoParameter);
      cmp(`${key}.reopen.kij`, restored?.kij, original?.kij, T.thermoParameter);
      exact(`${key}.reopen.source`, restored?.source, original?.source);
    }
    for (const expected of model.thermo?.prPairs ?? []) {
      const range = expected.temperatureRangeK;
      for (const [label, value] of [['input', before], ['solved', rb], ['stored', result?.reopen?.storedReadback], ['recomputed', reopened]]) {
        const actual = value?.thermo?.binaryInteractions?.find(pair => prPairKey(pair.compound1, pair.compound2) === prPairKey(expected.compound1, expected.compound2));
        const key = `thermo.pr.${label}.${expected.compound1}.${expected.compound2}`;
        cmp(`${key}.kij`, actual?.kij, expected.kij, T.thermoParameter);
        cmp(`${key}.reverseKij`, actual?.reverseKij, expected.kij, T.thermoParameter);
        exact(`${key}.source`, actual?.source, expected.source);
        exact(`${key}.parameterOrigin`, actual?.parameterOrigin, 'user-declared');
        cmp(`${key}.Tmin`, actual?.temperatureRangeK?.[0], range[0], T.temperatureK);
        cmp(`${key}.Tmax`, actual?.temperatureRangeK?.[1], range[1], T.temperatureK);
        const feedStreams = new Set(model.streams.filter(edge => model.units.some(unit =>
          unit.id === edge.source.unitId && unit.type === 'feed')).map(edge => edge.id));
        const points = Object.entries(value?.streams ?? {}).filter(([id, stream]) =>
          stream.massFlowKgPerS > 1e-12 && (label !== 'input' || feedStreams.has(id)))
          .map(([id, stream]) => ({ id, temperatureK: stream.temperatureK }));
        for (const [id, unit] of Object.entries(value?.units ?? {})) {
          for (const point of unit.stages ?? []) points.push({ id: `${id}.stage-${point.stage}`, temperatureK: point.temperatureK });
          for (const [index, point] of (unit.profile ?? []).entries()) points.push({ id: `${id}.profile-${index}`, temperatureK: point.temperatureK });
        }
        exact(`${key}.temperaturePointsPresent`, points.length > 0, true);
        for (const point of points) exact(`${key}.${point.id}.temperatureDomain`, finite(point.temperatureK) && point.temperatureK >= range[0] && point.temperatureK <= range[1], true);
      }
    }
  }
  if (model.propertyMethod === 'nrtl' && model.thermo.nrtl) {
    for (const key of ['compound1', 'compound2']) exact(`thermo.${key}`, before.thermo?.nrtl?.[key], model.thermo.nrtl[key]);
    for (const key of ['A12', 'A21', 'B12', 'B21', 'C12', 'C21', 'alpha12'])
      cmp(`thermo.${key}`, before.thermo?.nrtl?.[key] ?? before.thermo?.nrtl?.[key.toLowerCase()], model.thermo.nrtl[key], T.thermoParameter);
    for (const key of ['A12', 'A21', 'B12', 'B21', 'C12', 'C21', 'alpha12'])
      cmp(`thermo.reopen.${key}`, reopened.thermo?.nrtl?.[key] ?? reopened.thermo?.nrtl?.[key.toLowerCase()], model.thermo.nrtl[key], T.thermoParameter);
  }
  if (model.propertyMethod === 'nrtl' && model.thermo.nrtlPairs) {
    const activity = compileNrtl(model.compounds, model.thermo.nrtlPairs);
    if (model.thermo.nrtlPairs.some(pair => pair.temperatureRangeK !== undefined)) {
      for (const [stage, value] of [['input', before], ['solved', rb], ['stored', result.reopen?.storedReadback ?? {}], ['recomputed', reopened]]) {
        const issues = nrtlReadbackTemperatureIssues(model, value, { initial: stage === 'input' });
        exact(`thermo.nrtl.${stage}.declaredDomain`, issues.length ? issues.map(issue => `${issue.path}: ${issue.message}`).join('\n') : 'VALID', 'VALID');
      }
    }
    for (const stage of [{ name: 'input', value: before }, { name: 'solved', value: rb }, { name: 'reopen', value: reopened }]) {
      exact(`thermo.${stage.name}.automaticEstimation`, stage.value?.thermo?.autoEstimateMissingParameters, false);
      exact(`thermo.${stage.name}.pairCount`, stage.value?.thermo?.nrtlPairs?.length, model.thermo.nrtlPairs.length);
      for (const expected of model.thermo.nrtlPairs) {
        const actual = stage.value?.thermo?.nrtlPairs?.find(pair => pair.compound1 === expected.compound1 && pair.compound2 === expected.compound2);
        const key = `thermo.${stage.name}.${expected.compound1}.${expected.compound2}`;
        exact(`${key}.source`, actual?.source, expected.source);
        for (const field of NRTL_FIELDS) {
          cmp(`${key}.${field}`, actual?.[field], expected[field], T.thermoParameter);
          const reverseField = field === 'alpha12' ? field : field.slice(0, 1) + (field.endsWith('12') ? '21' : '12');
          cmp(`${key}.reverse.${field}`, actual?.reverse?.[field], expected[reverseField], T.thermoParameter);
        }
      }
      for (const point of stage.value?.thermo?.activityPoints ?? []) {
        const x = model.compounds.map(id => point.moleFractions[id]);
        const expected = activity(point.temperatureK, x);
        const key = `${point.streamId}.nrtl.${stage.name}.liquid${point.phaseId}`;
        exact(`${key}.phase`, [3, 4].includes(point.phaseId), true);
        cmp(`${key}.temperature`, point.temperatureK, stage.value?.streams?.[point.streamId]?.temperatureK, T.temperatureK);
        for (const [i, id] of model.compounds.entries()) exact(`${key}.${id}.fractionRange`, finite(x[i]) && x[i] >= 0 && x[i] <= 1, true);
        cmp(`${key}.compositionSum`, sum(x), 1, { atol: 1e-10, rtol: 0 });
        for (const [i, id] of model.compounds.entries())
          cmp(`${key}.${id}.lnGamma`, finite(point.activityCoefficients[id]) && point.activityCoefficients[id] > 0 ? Math.log(point.activityCoefficients[id]) : null,
            expected.lnGamma[i], { atol: 1e-10, rtol: 0 });
      }
    }
  }
  if (model.propertyMethod === 'original-unifac') {
    const data = getUnifacParameterData(), activity = compileOriginalUnifac(model.compounds, data);
    for (const [stage, value] of [['input', before], ['solved', rb], ['stored', result?.reopen?.storedReadback ?? {}], ['reopen', reopened]]) {
      const thermo = value.thermo;
      exact(`thermo.${stage}.activityImplementation`, thermo?.activityImplementation, 'AuraUnifacActivity');
      exact(`thermo.${stage}.energyModel`, thermo?.enthalpyEntropyCpCvCalculationMode, 'LeeKesler');
      exact(`thermo.${stage}.noFallback`, thermo?.flashSettings?.FailSafeCalculationMode, '3');
      exact(`thermo.${stage}.modelIdentity`, JSON.stringify(thermo?.modelIdentity), JSON.stringify(before.thermo?.modelIdentity));
      for (const stream of model.streams)
        exact(`${stream.id}.unifac.${stage}.specifiedFlash`, thermo?.streamFlashBehavior?.[stream.id]?.overrideSingleCompoundFlashBehavior, true);
      for (const compound of model.compounds)
        exact(`thermo.${stage}.${compound}.groups`, JSON.stringify(thermo?.unifacGroups?.[compound]), JSON.stringify(data.compounds[compound]));
      exact(`thermo.${stage}.occupiedPhases`, Array.isArray(thermo?.occupiedPhases), true);
      for (const point of thermo?.occupiedPhases ?? []) {
        const key = `${point.streamId}.unifac.${stage}.phase${point.phaseId}`;
        exact(`${key}.fluid`, [2, 3, 4].includes(point.phaseId), true);
        exact(`${key}.density`, finite(point.densityKgPerM3) && point.densityKgPerM3 > 0, true);
        exact(`${key}.enthalpy`, finite(point.enthalpyKJPerKg), true);
        cmp(`${key}.temperature`, point.temperatureK, value.streams?.[point.streamId]?.temperatureK, T.temperatureK);
        cmp(`${key}.pressure`, point.pressurePa, value.streams?.[point.streamId]?.pressurePa, T.pressurePa);
      }
      for (const point of thermo?.fugacityPoints ?? [])
        exact(`${point.streamId}.unifac.${stage}.phase${point.phaseId}.fugacity`, point.fugacityCoefficients.every(v => finite(v) && v > 0), true);
      for (const point of thermo?.activityPoints ?? []) {
        const expected = activity(point.temperatureK, point.moleFractions);
        for (const [i, compound] of model.compounds.entries())
          cmp(`${point.streamId}.unifac.${stage}.liquid${point.phaseId}.${compound}.lnGamma`,
            finite(point.gamma[i]) && point.gamma[i] > 0 ? Math.log(point.gamma[i]) : null,
            expected.lnGamma[i], { atol: 1e-10, rtol: 0 });
      }
    }
  }
  // Compare actual occupied phases; a native convergence flag alone is insufficient.
  for (const [stage, value] of [['input', before], ['solved', rb], ['stored', result?.reopen?.storedReadback ?? {}], ['reopen', reopened]]) {
    const points = value.thermo?.fugacityPoints;
    if (!Array.isArray(points)) continue; // Older engine readbacks have no phase diagnostics.
    const bound = { atol: model.propertyMethod === 'nrtl' ? 1e-12 : 1e-10, rtol: 0 };
    for (const stream of model.streams) {
      const phases = points.filter(point => point.streamId === stream.id), state = value.streams?.[stream.id];
      if (!phases.length) continue;
      const key = `${stream.id}.equilibrium.${stage}`;
      exact(`${key}.uniquePhases`, new Set(phases.map(phase => phase.phaseId)).size, phases.length);
      for (const phase of phases) {
        exact(`${key}.phase${phase.phaseId}.fluid`, [2, 3, 4].includes(phase.phaseId), true);
        exact(`${key}.phase${phase.phaseId}.compounds`, phase.compounds.join('|'), model.compounds.join('|'));
        exact(`${key}.phase${phase.phaseId}.flow`, finite(phase.molarFlowMolPerS) && phase.molarFlowMolPerS > 1e-12, true);
        cmp(`${key}.phase${phase.phaseId}.compositionSum`, sum(phase.moleFractions), 1, bound);
      }
      cmp(`${key}.totalMolarFlow`, sum(phases.map(phase => phase.molarFlowMolPerS)) / state?.molarFlowMolPerS, 1, bound);
      for (const [i, compound] of model.compounds.entries()) {
        for (const phase of phases) exact(`${key}.phase${phase.phaseId}.${compound}.phi`, finite(phase.fugacityCoefficients[i]) && phase.fugacityCoefficients[i] > 0, true);
        const amount = sum(phases.map(phase => phase.molarFlowMolPerS * phase.moleFractions[i]));
        cmp(`${key}.${compound}.componentResidual`, (amount - state?.composition?.[compound]?.molarFlowMolPerS) / state?.molarFlowMolPerS, 0, bound);
        for (const [j, left] of phases.entries()) for (const right of phases.slice(j + 1)) {
          const a = left.moleFractions[i] * left.fugacityCoefficients[i], b = right.moleFractions[i] * right.fugacityCoefficients[i];
          cmp(`${key}.${compound}.phase${left.phaseId}-${right.phaseId}.fugacityResidual`, Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-30), 0, bound);
        }
      }
    }
  }
  for (const stream of model.streams) {
    const s = rb.streams?.[stream.id], r = reopened.streams?.[stream.id];
    const packageName = { 'water-steam': 'Steam Tables (IAPWS-IF97)', nrtl: 'NRTL', 'original-unifac': 'UNIFAC', 'peng-robinson': 'Peng-Robinson (PR)', 'suspended-solids': 'Raoult\'s Law' }[model.propertyMethod];
    exact(`${stream.id}.propertyPackage`, s?.propertyPackage, packageName);
    if (model.propertyMethod === 'peng-robinson') exact(`${stream.id}.reopen.propertyPackage`, r?.propertyPackage, packageName);
    exact(`${stream.id}.mass.nonnegative`, finite(s?.massFlowKgPerS) && s.massFlowKgPerS >= -1e-12, true);
    cmp(`${stream.id}.reopen.mass`, r?.massFlowKgPerS, s?.massFlowKgPerS, T.massFlowKgPerS);
    if (finite(s?.massFlowKgPerS) && s.massFlowKgPerS > 1e-12) {
      exact(`${stream.id}.equilibrium`, s.atEquilibrium, true);
      exact(`${stream.id}.reopen.equilibrium`, r?.atEquilibrium, true);
      exact(`${stream.id}.temperature.positive`, finite(s.temperatureK) && s.temperatureK > 0, true);
      exact(`${stream.id}.pressure.positive`, finite(s.pressurePa) && s.pressurePa > 0, true);
      cmp(`${stream.id}.reopen.temperature`, r?.temperatureK, s.temperatureK, T.temperatureK);
      cmp(`${stream.id}.reopen.pressure`, r?.pressurePa, s.pressurePa, T.pressurePa);
      cmp(`${stream.id}.reopen.energy`, energy(r), energy(s), T.energyFlowKW);
      cmp(`${stream.id}.reopen.phase`, r?.vaporMoleFraction, s.vaporMoleFraction, REOPEN_PHASE);
      if (model.propertyMethod === 'suspended-solids') {
        cmp(`${stream.id}.vapor.absent`, s.vaporMoleFraction, 0, T.phaseFraction);
        cmp(`${stream.id}.reopen.vapor.absent`, r?.vaporMoleFraction, 0, T.phaseFraction);
        cmp(`${stream.id}.reopen.solidMass`, r?.solidMassFlowKgPerS, s.solidMassFlowKgPerS, T.massFlowKgPerS);
        cmp(`${stream.id}.reopen.solidPhase`, r?.solidMoleFraction, s.solidMoleFraction, T.phaseFraction);
        exact(`${stream.id}.solidMass.nonnegative`, finite(s.solidMassFlowKgPerS) && s.solidMassFlowKgPerS >= 0, true);
        cmp(`${stream.id}.calcite.solidMass`, s.solidComposition?.['Calcium Carbonate (Calcite)']?.massFlowKgPerS, component(s, 'Calcium Carbonate (Calcite)'), T.massFlowKgPerS);
      }
      cmp(`${stream.id}.composition.sum`, sum(model.compounds.map((c) => s.massFractions?.[c])), 1, T.massFraction);
      for (const c of model.compounds) {
        exact(`${stream.id}.${c}.fraction.range`, finite(s.massFractions?.[c]) && s.massFractions[c] >= 0 && s.massFractions[c] <= 1, true);
        cmp(`${stream.id}.reopen.${c}`, r?.massFractions?.[c], s.massFractions?.[c], T.massFraction);
      }
    }
  }
  for (const unit of model.units) {
    const inbound = model.streams.filter((s) => s.target.unitId === unit.id);
    const outbound = model.streams.filter((s) => s.source.unitId === unit.id);
    const ins = inbound.map((s) => rb.streams?.[s.id]), outs = outbound.map((s) => rb.streams?.[s.id]);
    const u = rb.units?.[unit.id], b = before.units?.[unit.id];
    if (unit.type === 'feed') {
      const s = before.streams?.[outbound[0]?.id];
      for (const key of ['temperatureK', 'pressurePa', 'massFlowKgPerS']) cmp(`${unit.id}.input.${key}`, s?.[key], unit.spec[key], T[key]);
      for (const c of model.compounds) cmp(`${unit.id}.input.${c}`, s?.massFractions?.[c], unit.spec.massFractions[c], T.massFraction);
      for (const key of ['temperatureK', 'pressurePa', 'massFlowKgPerS']) cmp(`${unit.id}.solved.${key}`, outs[0]?.[key], unit.spec[key], T[key]);
      for (const c of model.compounds) cmp(`${unit.id}.solved.${c}`, outs[0]?.massFractions?.[c], unit.spec.massFractions[c], T.massFraction);
      continue;
    }
    if (unit.type === 'product') continue;
    exact(`${unit.id}.calculated`, u?.calculated, true);
    exact(`${unit.id}.reopen.calculated`, reopened.units?.[unit.id]?.calculated, true);
    if (unit.type === 'absorption_column') {
      const spec = unit.spec, restored = reopened.units?.[unit.id];
      for (const [label, column] of [['input', b], ['solved', u], ['reopen', restored]]) {
        for (const key of ['stageCount', 'maximumIterations', 'mode']) exact(`${unit.id}.${label}.${key}`, column?.[key], spec[key]);
        exact(`${unit.id}.${label}.solvingMethod`, column?.solvingMethod, 'Newton-Raphson (Naphtali-Sandholm)');
        exact(`${unit.id}.${label}.feedIds`, Object.keys(column?.feedStages ?? {}).sort().join('|'), inbound.map(s => s.id).sort().join('|'));
        for (const feed of inbound) exact(`${unit.id}.${label}.${feed.id}.stage`, column?.feedStages?.[feed.id], spec.feedStages[feed.id]);
        for (const key of ['topPressurePa', 'pressureDropPa']) cmp(`${unit.id}.${label}.${key}`, column?.[key], spec[key], T.pressurePa);
      }
      const columnStates = [['solved', u, rb], ['reopen', restored, reopened]];
      if (spec.mode === 'liquid-liquid') {
        const saved = result?.reopen?.storedReadback;
        columnStates.push(['stored', saved?.units?.[unit.id], saved ?? {}]);
        exact(`${unit.id}.stored.stageCache`, JSON.stringify(u?.stages) === JSON.stringify(saved?.units?.[unit.id]?.stages), true);
        exact(`${unit.id}.stored.residualCache`, JSON.stringify(u?.stageResiduals) === JSON.stringify(saved?.units?.[unit.id]?.stageResiduals), true);
      }
      for (const [label, column, readback] of columnStates) {
        if (spec.mode === 'liquid-liquid') {
          exact(`${unit.id}.${label}.nativeMode`, column?.nativeMode, 'Extractor');
          exact(`${unit.id}.${label}.phase1`, column?.phase1, 'liquid'); exact(`${unit.id}.${label}.phase2`, column?.phase2, 'liquid');
          for (const key of ['internalTolerance', 'externalTolerance']) exact(`${unit.id}.${label}.${key}`, column?.[key], 1e-10);
          exact(`${unit.id}.${label}.noIdealFallback`, readback.thermo?.flashSettings?.FailSafeCalculationMode, '3');
          exact(`${unit.id}.${label}.skipEquilibrium`, readback.thermo?.skipEquilibriumOnDefinedStreams, false);
        }
        exact(`${unit.id}.${label}.nativeIterationCounter`, Number.isInteger(column?.iterationsTaken) && column.iterationsTaken >= 0 && column.iterationsTaken <= spec.maximumIterations, true);
        exact(`${unit.id}.${label}.stageCount`, column?.stages?.length, spec.stageCount);
        exact(`${unit.id}.${label}.stageResidualCount`, column?.stageResiduals?.length, spec.stageCount);
        cmp(`${unit.id}.${label}.adiabaticDuty`, column?.heatDutyKW, 0, T.heatDutyKW);
        for (const [i, stage] of (column?.stages ?? []).entries()) {
          const key = `${unit.id}.${label}.stage.${i + 1}`, residual = column?.stageResiduals?.[i];
          if (spec.mode === 'liquid-liquid') {
            exact(`${key}.twoPositivePhases`, stage.liquidMolarFlowMolPerS > 0 && stage.vaporMolarFlowMolPerS > 0, true);
            exact(`${key}.distinctPhases`, model.compounds.some(c => stage.liquidMoleFractions?.[c] !== stage.vaporMoleFractions?.[c]), true);
            for (const [j, c] of model.compounds.entries()) cmp(`${key}.${c}.liquidEquilibrium`, residual?.fugacityRelativeResiduals?.[j], 0, { atol: 1e-10, rtol: 0 });
          }
          exact(key + '.number', stage.stage, i + 1);
          exact(key + '.temperature', finite(stage.temperatureK) && stage.temperatureK > 0, true);
          cmp(key + '.pressure', stage.pressurePa, spec.topPressurePa + i * spec.pressureDropPa / (spec.stageCount - 1), T.pressurePa);
          cmp(key + '.reopen.temperature', stage.temperatureK, u?.stages?.[i]?.temperatureK, { atol: 1e-5, rtol: 0 });
          for (const phase of ['liquid', 'vapor']) {
            const flow = stage[phase + 'MolarFlowMolPerS'], fractions = stage[phase + 'MoleFractions'];
            exact(key + '.' + phase + '.flow', finite(flow) && flow >= 0, true);
            if (flow > 0) {
              cmp(key + '.' + phase + '.sum', sum(model.compounds.map(c => fractions?.[c])), 1, T.massFraction);
              for (const c of model.compounds) exact(key + '.' + phase + '.' + c + '.range', finite(fractions?.[c]) && fractions[c] >= 0 && fractions[c] <= 1, true);
            }
          }
          exact(key + '.residual.number', residual?.stage, i + 1);
          exact(key + '.residual.componentCount', residual?.componentMoleResidualsMolPerS?.length, model.compounds.length);
          for (const [j, c] of model.compounds.entries()) cmp(key + '.' + c + '.moleResidual', residual?.componentMoleResidualsMolPerS?.[j], 0, MOLAR_FLOW);
          cmp(key + '.energyResidual', residual?.energyResidualKW, 0, T.energyFlowKW);
          for (const field of ['fugacityRelativeResiduals', 'fugacityAbsoluteResidualsPa']) {
            exact(key + '.' + field + '.count', residual?.[field]?.length, model.compounds.length);
            exact(key + '.' + field + '.finite', residual?.[field]?.every(finite), true);
          }
        }
        const inlet = inbound.map(s => readback.streams?.[s.id]), outlet = outbound.map(s => readback.streams?.[s.id]);
        cmp(`${unit.id}.${label}.massBalance`, sum(outlet.map(s => s?.massFlowKgPerS)), sum(inlet.map(s => s?.massFlowKgPerS)), T.massFlowKgPerS);
        for (const c of model.compounds) cmp(`${unit.id}.${label}.${c}.moleBalance`, sum(outlet.map(s => molarComponent(s, c))), sum(inlet.map(s => molarComponent(s, c))), MOLAR_FLOW);
        cmp(`${unit.id}.${label}.energyBalance`, sum(outlet.map(energy)), sum([...inlet.map(energy), column?.heatDutyKW]), T.energyFlowKW);
      }
      continue;
    }
    if (unit.type === 'distillation_column') {
      const restored = reopened.units?.[unit.id];
      for (const [label, column] of [['input', b], ['solved', u], ['reopen', restored]]) {
        for (const key of ['stageCount', 'feedStage', 'maximumIterations']) exact(`${unit.id}.${label}.${key}`, column?.[key], unit.spec[key]);
        exact(`${unit.id}.${label}.solvingMethod`, column?.solvingMethod, unit.spec.solvingMethod === 'naphtali-sandholm' ? 'AURA MESH Newton (Naphtali-Sandholm)' : 'Wang-Henke (Bubble Point)');
        exact(`${unit.id}.${label}.condenserType`, column?.condenserType, 'Total_Condenser');
        exact(`${unit.id}.${label}.condenserSpecType`, column?.condenserSpecType, 'Stream_Ratio');
        exact(`${unit.id}.${label}.reboilerSpecType`, column?.reboilerSpecType, 'Product_Molar_Flow_Rate');
        exact(`${unit.id}.${label}.reboilerSpecUnit`, column?.reboilerSpecUnit, 'mol/s');
        for (const key of ['refluxRatio', 'bottomsMolarFlowMolPerS']) cmp(`${unit.id}.${label}.${key}`, column?.[key], unit.spec[key], T.thermoParameter);
        for (const key of ['topPressurePa', 'pressureDropPa']) cmp(`${unit.id}.${label}.${key}`, column?.[key], unit.spec[key], T.pressurePa);
      }
      for (const [label, column, readback] of [['solved', u, rb], ['reopen', restored, reopened]]) {
        exact(`${unit.id}.${label}.iterations`, unit.spec.solvingMethod === 'naphtali-sandholm'
          ? column?.iterationsTaken === 0 && column?.nativeNewtonDiagnostics?.initialEstimateAttempts === 1
            && Number.isInteger(column?.nativeNewtonDiagnostics?.residualEvaluations) && column.nativeNewtonDiagnostics.residualEvaluations > 0
            && column.nativeNewtonDiagnostics.maximumIterationsPerNumericalAttempt === unit.spec.maximumIterations
          : Number.isInteger(column?.iterationsTaken) && column.iterationsTaken > 0 && column.iterationsTaken <= unit.spec.maximumIterations, true);
        if (unit.spec.solvingMethod === 'naphtali-sandholm') {
          const diagnostics = column?.nativeNewtonDiagnostics;
          exact(`${unit.id}.${label}.nativeNewton.solver`, diagnostics?.solver, 'Napthali-Sandholm');
          exact(`${unit.id}.${label}.nativeNewton.analyticalJacobian`, typeof diagnostics?.analyticalJacobianEnabled, 'boolean');
          exact(`${unit.id}.${label}.nativeNewton.numericalPolicy`, diagnostics?.numericalPolicy, 'Native Broyden when analytical Jacobian is disabled; damped Newton and reset Newton on the same MESH equations.');
          exact(`${unit.id}.${label}.nativeNewton.counterSemantics`, diagnostics?.nativeIterationCounterSemantics, 'Legacy native ic/ec remain zero; residualEvaluations is a function evaluation count, not an iteration count.');
        }
        exact(`${unit.id}.${label}.stageResults`, column?.stages?.length, unit.spec.stageCount);
        for (const [i, stage] of (column?.stages ?? []).entries()) {
          const prefix = `${unit.id}.${label}.stage.${i + 1}`;
          exact(`${prefix}.number`, stage.stage, i + 1);
          exact(`${prefix}.temperature.positive`, finite(stage.temperatureK) && stage.temperatureK > 0, true);
          cmp(`${prefix}.pressure`, stage.pressurePa, unit.spec.topPressurePa + i / (unit.spec.stageCount - 1) * unit.spec.pressureDropPa, T.pressurePa);
          cmp(`${prefix}.reopen.temperature`, stage.temperatureK, u?.stages?.[i]?.temperatureK, { atol: 1e-5, rtol: 0 });
          for (const phase of ['liquid', 'vapor']) {
            const flow = stage[`${phase}MolarFlowMolPerS`], fractions = stage[`${phase}MoleFractions`];
            exact(`${prefix}.${phase}.flow`, finite(flow) && flow >= 0, true);
            if (flow > 1e-12) {
              cmp(`${prefix}.${phase}.sum`, sum(model.compounds.map(c => fractions?.[c])), 1, T.massFraction);
              for (const compound of model.compounds)
                exact(`${prefix}.${phase}.${compound}.range`, finite(fractions?.[compound]) && fractions[compound] >= 0 && fractions[compound] <= 1, true);
            }
          }
        }
        const inlet = inbound.map(s => readback.streams?.[s.id]), outlet = outbound.map(s => readback.streams?.[s.id]);
        const bottoms = readback.streams?.[outbound.find(s => s.source.port === 'bottoms')?.id];
        cmp(`${unit.id}.${label}.bottoms.flow`, bottoms?.molarFlowMolPerS, unit.spec.bottomsMolarFlowMolPerS, MOLAR_FLOW);
        cmp(`${unit.id}.${label}.mass.balance`, sum(outlet.map(s => s?.massFlowKgPerS)), sum(inlet.map(s => s?.massFlowKgPerS)), T.massFlowKgPerS);
        cmp(`${unit.id}.${label}.molar.balance`, sum(outlet.map(s => s?.molarFlowMolPerS)), sum(inlet.map(s => s?.molarFlowMolPerS)), MOLAR_FLOW);
        for (const compound of model.compounds)
          cmp(`${unit.id}.${label}.${compound}.balance`, sum(outlet.map(s => molarComponent(s, compound))), sum(inlet.map(s => molarComponent(s, compound))), MOLAR_FLOW);
        for (const duty of ['condenserDutyKW', 'reboilerDutyKW']) {
          exact(`${unit.id}.${label}.${duty}.positive`, finite(column?.[duty]) && column[duty] > 0, true);
          cmp(`${unit.id}.${label}.${duty}.reopen`, column?.[duty], u?.[duty], T.heatDutyKW);
        }
        cmp(`${unit.id}.${label}.netDuty`, column?.heatDutyKW, finite(column?.reboilerDutyKW) && finite(column?.condenserDutyKW) ? column.reboilerDutyKW - column.condenserDutyKW : null, T.heatDutyKW);
        cmp(`${unit.id}.${label}.energy.balance`, sum(outlet.map(energy)), sum([...inlet.map(energy), column?.heatDutyKW]), T.energyFlowKW);
      }
      if (['original-unifac', 'peng-robinson'].includes(model.propertyMethod)) {
        const unifac = model.propertyMethod === 'original-unifac';
        const calculate = unifac ? compileOriginalUnifac(model.compounds, getUnifacParameterData()) : null;
        for (const [label, readback] of [['solved', rb], ['stored', result?.reopen?.storedReadback], ['reopen', reopened]]) {
          const column = readback?.units?.[unit.id];
          exact(`${unit.id}.${label}.stageResidualCount`, column?.stageResiduals?.length, unit.spec.stageCount);
          for (const [i, stage] of (column?.stages ?? []).entries()) {
            const key = `${unit.id}.${label}.stage.${i + 1}`, residual = column?.stageResiduals?.[i];
            exact(key + '.residual.number', residual?.stage, i + 1);
            exact(key + '.residual.compounds', JSON.stringify(residual?.compounds), JSON.stringify(model.compounds));
            const occupied = stage.liquidMolarFlowMolPerS > 1e-12 && stage.vaporMolarFlowMolPerS > 1e-12;
            if (!unifac) exact(key + '.equilibriumApplicable', residual?.equilibriumApplicable, occupied);
            for (const field of ['componentMoleResidualsMolPerS', 'fugacityRelativeResiduals', 'kValues', 'liquidFugacityCoefficients', 'vaporFugacityCoefficients', ...(unifac ? ['gamma'] : [])])
              exact(key + '.' + field + '.count', residual?.[field]?.length, model.compounds.length);
            for (const [j, compound] of model.compounds.entries()) {
              cmp(key + '.' + compound + '.moleResidual', residual?.componentMoleResidualsMolPerS?.[j], 0, MOLAR_FLOW);
              if (unifac || occupied) cmp(key + '.' + compound + '.fugacityResidual', residual?.fugacityRelativeResiduals?.[j], 0, { atol: 1e-10, rtol: 0 });
              for (const field of ['kValues', 'liquidFugacityCoefficients', 'vaporFugacityCoefficients', ...(unifac ? ['gamma'] : [])])
                exact(key + '.' + compound + '.' + field, finite(residual?.[field]?.[j]) && residual[field][j] > 0, true);
              const liquid = stage.liquidMoleFractions[compound] * residual?.liquidFugacityCoefficients?.[j];
              const vapor = stage.vaporMoleFractions[compound] * residual?.vaporFugacityCoefficients?.[j];
              if (unifac || occupied) cmp(key + '.' + compound + '.directFugacity', (liquid - vapor) / Math.max(Math.abs(liquid), Math.abs(vapor), 1e-300), 0, { atol: 1e-10, rtol: 0 });
              if (!unifac && occupied) {
                const actualK = residual?.liquidFugacityCoefficients?.[j] / residual?.vaporFugacityCoefficients?.[j];
                cmp(key + '.' + compound + '.actualK', residual?.kValues?.[j] / actualK - 1, 0, { atol: 1e-10, rtol: 0 });
                cmp(key + '.' + compound + '.cachedFugacityK', residual?.fugacityKValues?.[j] / actualK - 1, 0, { atol: 1e-10, rtol: 0 });
              }
              const previous = column.stages[i - 1], next = column.stages[i + 1];
              const feed = stage.stage === unit.spec.feedStage ? sum(inbound.map(stream => molarComponent(readback.streams?.[stream.id], compound))) : 0;
              const inflow = (previous ? previous.liquidMolarFlowMolPerS * previous.liquidMoleFractions[compound] : 0)
                + (next ? next.vaporMolarFlowMolPerS * next.vaporMoleFractions[compound] : 0) + feed;
              const distillate = i === 0 ? sum(outbound.filter(stream => stream.source.port === 'distillate').map(stream => molarComponent(readback.streams?.[stream.id], compound))) : 0;
              const outflow = stage.liquidMolarFlowMolPerS * stage.liquidMoleFractions[compound] + stage.vaporMolarFlowMolPerS * stage.vaporMoleFractions[compound] + distillate;
              cmp(key + '.' + compound + '.directMoleResidual', inflow - outflow, 0, MOLAR_FLOW);
            }
            cmp(key + '.bubbleResidual', residual?.bubbleResidual, 0, { atol: 1e-9, rtol: 0 });
            cmp(key + '.directBubbleResidual', sum(model.compounds.map((compound, j) => residual?.kValues?.[j] * stage.liquidMoleFractions[compound])) - 1, 0, { atol: 1e-9, rtol: 0 });
            cmp(key + '.energyResidual', residual?.energyResidualKW, 0, T.energyFlowKW);
            const previous = column.stages[i - 1], next = column.stages[i + 1];
            const directEnergy = residual?.stageHeatKW
              + (previous ? previous.liquidMolarFlowMolPerS * column.stageResiduals?.[i - 1]?.liquidEnthalpyKJPerMol : 0)
              + (next ? next.vaporMolarFlowMolPerS * column.stageResiduals?.[i + 1]?.vaporEnthalpyKJPerMol : 0)
              + (stage.stage === unit.spec.feedStage ? sum(inbound.map(stream => energy(readback.streams?.[stream.id]))) : 0)
              - stage.liquidMolarFlowMolPerS * residual?.liquidEnthalpyKJPerMol - stage.vaporMolarFlowMolPerS * residual?.vaporEnthalpyKJPerMol
              - (i === 0 ? sum(outbound.filter(stream => stream.source.port === 'distillate').map(stream => readback.streams?.[stream.id]?.molarFlowMolPerS)) * residual?.liquidEnthalpyKJPerMol : 0);
            cmp(key + '.directEnergyResidual', directEnergy, 0, T.energyFlowKW);
            if (!unifac && !occupied) {
              exact(key + '.totalCondenser', i === 0 && stage.vaporMolarFlowMolPerS === 0 && column.condenserType === 'Total_Condenser', true);
              const bubble = residual?.incipientBubble;
              cmp(key + '.incipient.temperature', bubble?.actualStageTemperatureDifferenceK, 0, { atol: 1e-5, rtol: 0 });
              cmp(key + '.incipient.temperature.actual', bubble?.temperatureK, stage.temperatureK, { atol: 1e-5, rtol: 0 });
              cmp(key + '.incipient.bubbleResidual', bubble?.bubbleResidual, 0, { atol: 1e-9, rtol: 0 });
              exact(key + '.incipient.compoundCount', bubble?.fugacityRelativeResiduals?.length, model.compounds.length);
              for (const [j, compound] of model.compounds.entries()) {
                cmp(key + '.' + compound + '.incipient.fugacity', bubble?.fugacityRelativeResiduals?.[j], 0, { atol: 1e-10, rtol: 0 });
                const a = stage.liquidMoleFractions[compound] * bubble?.liquidFugacityCoefficients?.[j];
                const b = bubble?.vaporMoleFractions?.[j] * bubble?.vaporFugacityCoefficients?.[j];
                cmp(key + '.' + compound + '.incipient.directFugacity', (a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300), 0, { atol: 1e-10, rtol: 0 });
              }
            }
            if (unifac) {
              const x = model.compounds.map(compound => stage.liquidMoleFractions?.[compound]), expected = calculate(stage.temperatureK, x);
              for (const [j, compound] of model.compounds.entries())
                cmp(key + '.' + compound + '.lnGamma', finite(residual?.gamma?.[j]) && residual.gamma[j] > 0 ? Math.log(residual.gamma[j]) : null,
                  expected.lnGamma[j], { atol: 1e-10, rtol: 0 });
            }
            for (const field of ['liquidEnthalpyKJPerMol', 'vaporEnthalpyKJPerMol', 'stageHeatKW', ...(unifac ? ['excessEnthalpyJPerMol', 'excessHeatCapacityJPerMolK'] : [])])
              exact(key + '.' + field + '.finite', finite(residual?.[field]), true);
          }
        }
      }
      continue;
    }
    if (['pfr', 'cstr'].includes(unit.type)) {
      const isPfr = unit.type === 'pfr';
      const restored = reopened.units?.[unit.id], spec = unit.spec;
      const mode = { isothermal: 'Isothermic', adiabatic: 'Adiabatic', 'outlet-temperature': 'OutletTemperature' }[spec.mode];
      const set = model.reactionSets.find(set => set.id === spec.reactionSetId);
      const expressions = new Map(set.reactionIds.map(id => model.reactions.find(reaction => reaction.id === id))
        .filter(reaction => ['kinetic-expression', 'catalytic-expression'].includes(reaction.type)).map(reaction => [reaction.id, compileRateExpression(reaction.rateExpression)]));
      const liquid = model.reactions.find(reaction => set.reactionIds.includes(reaction.id)).phase === 'liquid';
      const phaseFraction = liquid ? 'liquid1MoleFraction' : 'vaporMoleFraction';
      cmp(`${unit.id}.inlet.${liquid ? 'liquid' : 'vapor'}`, ins[0]?.[phaseFraction], 1, T.phaseFraction);
      const parameterStates = [['input', b], ['solved', u], ['reopen', restored]];
      if (expressions.size) parameterStates.push(['stored', result.reopen?.storedReadback?.units?.[unit.id]]);
      for (const [stage, reactor] of parameterStates) {
        exact(`${unit.id}.${stage}.mode`, reactor?.mode, mode);
        exact(`${unit.id}.${stage}.reactionSet`, reactor?.reactionSetId, `AURA_SET_${set.id}`);
        if (isPfr) {
          exact(`${unit.id}.${stage}.solver`, reactor?.internalSolver, spec.solver === 'aura-rk45' ? 4 : spec.solver === 'bdf' ? 3 : 0);
          for (const key of ['odeAbsoluteTolerance', 'odeRelativeTolerance'])
            if (spec[key] !== undefined) exact(`${unit.id}.${stage}.${key}`, reactor?.[key], spec[key]);
        } else for (const key of ['steadyStateTolerance', 'maximumIterations', 'initialTimeSteps'])
          if (spec[key] !== undefined) exact(`${unit.id}.${stage}.${key}`, reactor?.[key], spec[key]);
        for (const key of isPfr ? ['volumeM3', 'volumeStepFraction', 'pressureDropPa'] : ['volumeM3', 'pressureDropPa']) cmp(`${unit.id}.${stage}.${key}`, reactor?.[key], spec[key], T.thermoParameter);
        if (spec.catalystMassKg !== undefined) {
          exact(`${unit.id}.${stage}.catalyst.normalization`, reactor?.catalyst?.normalization, 'catalyst-mass');
          cmp(`${unit.id}.${stage}.catalyst.massKg`, reactor?.catalyst?.massKg, spec.catalystMassKg, T.thermoParameter);
          exact(`${unit.id}.${stage}.catalyst.source`, reactor?.catalyst?.source, spec.catalystDataSource);
          if (isPfr) {
            cmp(`${unit.id}.${stage}.catalyst.loading`, reactor?.catalyst?.loadingKgPerTotalBedM3, spec.catalystMassKg / spec.volumeM3, T.thermoParameter);
            cmp(`${unit.id}.${stage}.catalyst.voidFraction`, reactor?.catalyst?.voidFraction, spec.catalystVoidFraction, T.thermoParameter);
          }
          for (const id of set.reactionIds) {
            exact(`${unit.id}.${stage}.${id}.nativeType`, reactor?.catalyst?.reactionTypes?.[`AURA_RXN_${id}`], 'Heterogeneous_Catalytic');
            exact(`${unit.id}.${stage}.${id}.dataSource`, reactor?.catalyst?.kineticSources?.[`AURA_RXN_${id}`], model.reactions.find(r => r.id === id).dataSource);
          }
        }
        exact(`${unit.id}.${stage}.reactionCount`, reactor?.reactions?.length, set.reactionIds.length);
        for (const id of set.reactionIds) {
          const expected = model.reactions.find(r => r.id === id), actual = reactor?.reactions?.find(r => r.id === `AURA_RXN_${id}`);
          const key = `${unit.id}.${stage}.${id}`;
          exact(`${key}.enabled`, actual?.enabled, true); exact(`${key}.base`, actual?.baseCompound, expected.baseCompound);
          exact(`${key}.phase`, actual?.phase, expected.phase === 'liquid' ? 'Liquid' : 'Vapor'); exact(`${key}.basis`, actual?.basis, 'MolarConc');
          exact(`${key}.concentrationUnit`, actual?.concentrationUnit, 'mol/m3'); exact(`${key}.rateUnit`, actual?.rateUnit, expected.type === 'catalytic-expression' ? 'mol/[kgcat.s]' : 'mol/[m3.s]');
          cmp(`${key}.Tmin`, actual?.minimumTemperatureK, expected.temperatureRangeK[0], T.temperatureK);
          cmp(`${key}.Tmax`, actual?.maximumTemperatureK, expected.temperatureRangeK[1], T.temperatureK);
          exact(`${key}.compounds`, Object.keys(actual?.stoichiometry ?? {}).sort().join('|'), Object.keys(expected.stoichiometry).sort().join('|'));
          for (const [compound, coefficient] of Object.entries(expected.stoichiometry)) {
            cmp(`${key}.${compound}.coefficient`, actual?.stoichiometry?.[compound], coefficient, T.thermoParameter);
            if (!['kinetic-expression', 'catalytic-expression'].includes(expected.type)) for (const direction of ['forward', 'reverse']) cmp(`${key}.${compound}.${direction}.order`, actual?.[direction]?.orders?.[compound], expected[direction]?.orders?.[compound] ?? 0, T.thermoParameter);
          }
          if (['kinetic-expression', 'catalytic-expression'].includes(expected.type)) {
            const formula = emitNativeRateExpression(expected.rateExpression, expected.stoichiometry);
            exact(`${key}.rateExpression.marker`, actual?.rateExpression?.marker, expected.type === 'catalytic-expression' ? 'AURA_FULL_CATALYST_MASS_RATE_V1' : 'AURA_FULL_VOLUME_RATE_V1');
            exact(`${key}.rateExpression.direction`, actual?.rateExpression?.direction, expected.rateExpression.direction === 'forward' ? 'AURA_FORWARD' : 'AURA_NET');
            for (const field of ['numeratorExpression', 'denominatorExpression']) exact(`${key}.rateExpression.${field}`, actual?.rateExpression?.[field], formula[field]);
            exact(`${key}.rateExpression.definition`, actual?.rateExpression?.definition === undefined ? undefined : JSON.stringify(actual.rateExpression.definition), JSON.stringify(expected.rateExpression));
          }
          for (const direction of ['kinetic-expression', 'catalytic-expression'].includes(expected.type) ? [] : ['forward', 'reverse']) {
            cmp(`${key}.${direction}.A`, actual?.[direction]?.a, expected[direction]?.preExponentialFactor ?? 0, T.thermoParameter);
            cmp(`${key}.${direction}.E`, actual?.[direction]?.e, expected[direction]?.activationEnergyJPerMol ?? 0, T.thermoParameter);
            exact(`${key}.${direction}.energyUnit`, actual?.[direction]?.energyUnit, 'J/mol');
          }
        }
      }
      const kineticStates = [['solved', u, ins, outs], ['reopen', restored, inbound.map(s => reopened.streams?.[s.id]), outbound.map(s => reopened.streams?.[s.id])]];
      if (!isPfr && result.engine?.phaseSpecificCstrReadback) {
        const stored = result.reopen?.storedReadback;
        kineticStates.push(['stored', stored?.units?.[unit.id], inbound.map(s => stored?.streams?.[s.id]), outbound.map(s => stored?.streams?.[s.id])]);
      }
      for (const [stage, reactor, inlet, outlet] of kineticStates) {
        cmp(`${unit.id}.${stage}.mass.balance`, sum(outlet.map(s => s?.massFlowKgPerS)), sum(inlet.map(s => s?.massFlowKgPerS)), T.massFlowKgPerS);
        const atomFlow = (stream, element) => sum(model.compounds.map(compound => molarComponent(stream, compound) * (KNOWN_ELEMENTS[compound]?.[element] ?? 0)));
        for (const element of reactionElements(model.compounds))
          cmp(`${unit.id}.${stage}.${element}.balance`, sum(outlet.map(s => atomFlow(s, element))), sum(inlet.map(s => atomFlow(s, element))), MOLAR_FLOW);
        const enthalpy = stream => sum([energy(stream), ...model.compounds.map(compound => component(stream, compound) * rb.thermo?.formationEnthalpyKJPerKg?.[compound])]);
        cmp(`${unit.id}.${stage}.energy.formationCorrected`, sum(outlet.map(enthalpy)), sum([...inlet.map(enthalpy), reactor?.heatDutyKW]), T.energyFlowKW);
        cmp(`${unit.id}.${stage}.pressure`, outlet[0]?.pressurePa, finite(inlet[0]?.pressurePa) ? inlet[0].pressurePa - spec.pressureDropPa : null, T.pressurePa);
        if (spec.mode !== 'adiabatic') cmp(`${unit.id}.${stage}.temperature`, outlet[0]?.temperatureK, spec.mode === 'isothermal' ? inlet[0]?.temperatureK : spec.outletTemperatureK, T.temperatureK);
        if (spec.mode === 'adiabatic') cmp(`${unit.id}.${stage}.zeroDuty`, reactor?.heatDutyKW, 0, T.heatDutyKW);
        if (isPfr) exact(`${unit.id}.${stage}.profile.present`, reactor?.profile?.length > 0, true);
        for (const id of set.reactionIds) {
          const range = model.reactions.find(r => r.id === id).temperatureRangeK;
          const temperatures = isPfr ? reactor?.profile?.map(point => point.temperatureK) : [outlet[0]?.temperatureK];
          exact(`${unit.id}.${stage}.${id}.temperatureDomain`, temperatures?.every(value => finite(value) && computedTemperatureInRange(value, range)), true);
        }
        if (!isPfr) {
          const product = outlet[0], q = product?.volumetricFlowM3PerS;
          const phaseSpecific = result.engine?.phaseSpecificCstrReadback === true;
          const phaseVolume = phase => {
            const value = product?.kineticPhases?.[phase]?.volumetricFlowM3PerS;
            return value === null && product?.[phase === 'vapor' ? 'vaporMoleFraction' : 'liquid1MoleFraction'] === 0 ? 0 : value;
          };
          if (phaseSpecific) {
            exact(`${unit.id}.${stage}.kineticPhases.present`, !!product?.kineticPhases, true);
            cmp(`${unit.id}.${stage}.kineticPhases.volume`, sum(['liquid', 'vapor'].map(phaseVolume)), q, { atol: 1e-12, rtol: 1e-10 });
            for (const phase of ['liquid', 'vapor']) if (product?.kineticPhases?.[phase]?.volumetricFlowM3PerS === null) {
              const key = `${unit.id}.${stage}.kineticPhases.${phase}.absent`, occupied = product.kineticPhases[phase === 'vapor' ? 'liquid' : 'vapor'];
              exact(key + '.fraction', product[phase === 'vapor' ? 'vaporMoleFraction' : 'liquid1MoleFraction'], 0);
              cmp(key + '.occupiedMass', occupied?.massFlowKgPerS, product.massFlowKgPerS, { atol: 1e-12, rtol: 1e-10 });
              cmp(key + '.occupiedMoles', occupied?.molarFlowMolPerS, product.molarFlowMolPerS, { atol: 1e-12, rtol: 1e-10 });
            }
          } else cmp(`${unit.id}.${stage}.outlet.${liquid ? 'liquid' : 'vapor'}`, product?.[phaseFraction], 1, T.phaseFraction);
          const extents = set.reactionIds.map(id => {
            const reaction = model.reactions.find(r => r.id === id);
            const phase = product?.kineticPhases?.[reaction.phase], phaseQ = phaseSpecific ? phaseVolume(reaction.phase) : q;
            if (phaseSpecific) {
              const key = `${unit.id}.${stage}.${id}.reactionPhase`;
              exact(key + '.volume', finite(phaseQ) && phaseQ >= 0 && finite(q) && q > 0, true);
              if (phaseQ > 0) {
                exact(key + '.density', finite(phase?.densityKgPerM3) && phase.densityKgPerM3 > 0, true);
                cmp(key + '.volumeIdentity', phaseQ, phase?.massFlowKgPerS / phase?.densityKgPerM3, { atol: 1e-12, rtol: 1e-10 });
                for (const compound of model.compounds) {
                  const concentration = phase?.concentrationMolPerM3?.[compound];
                  exact(key + '.' + compound + '.concentration', finite(concentration) && concentration >= 0, true);
                  cmp(key + '.' + compound + '.molarityIdentity', concentration, phase?.molarComponentFlowMolPerS?.[compound] / phaseQ, { atol: 1e-10, rtol: 1e-10 });
                }
              } else if (phase?.volumetricFlowM3PerS !== null) {
                cmp(key + '.absentMass', phase?.massFlowKgPerS, 0, { atol: 1e-12, rtol: 0 });
                cmp(key + '.absentMoles', phase?.molarFlowMolPerS, 0, { atol: 1e-12, rtol: 0 });
              }
            }
            const rate = law => law ? law.preExponentialFactor * Math.exp(-law.activationEnergyJPerMol / (8.314 * product?.temperatureK))
              * Object.entries(law.orders).reduce((value, [compound, order]) => value * (phaseSpecific ? phase?.concentrationMolPerM3?.[compound] : molarComponent(product, compound) / q) ** order, 1) : 0;
            let netRate;
            if (['kinetic-expression', 'catalytic-expression'].includes(reaction.type) && !(phaseSpecific && phaseQ === 0)) {
              try {
                netRate = expressions.get(id).evaluate({ temperatureK: product?.temperatureK,
                  concentrations: phaseSpecific ? phase?.concentrationMolPerM3 : Object.fromEntries(model.compounds.map(compound => [compound, molarComponent(product, compound) / q])) }, { computedTemperature: true });
                exact(`${unit.id}.${stage}.${id}.rateExpression.domain`, true, true);
              } catch (error) {
                if (!(error instanceof RateExpressionError)) throw error;
                exact(`${unit.id}.${stage}.${id}.rateExpression.domain`, error.code, 'VALID_RATE_DOMAIN');
              }
            } else netRate = rate(reaction.forward) - rate(reaction.reverse);
            const extent = phaseSpecific && phaseQ === 0 ? 0 : finite(netRate) ? netRate * (reaction.type === 'catalytic-expression' ? spec.catalystMassKg : spec.volumeM3 * (phaseSpecific ? phaseQ / q : 1)) / -reaction.stoichiometry[reaction.baseCompound] : null;
            return { reaction, extent };
          });
          const residuals = model.compounds.map(compound => {
            const expected = sum([sum(inlet.map(stream => molarComponent(stream, compound))), ...extents.map(({ reaction, extent }) => (reaction.stoichiometry[compound] ?? 0) * extent)]);
            cmp(`${unit.id}.${stage}.${compound}.steadyBalance`, molarComponent(product, compound), expected, MOLAR_FLOW);
            return Math.abs(molarComponent(product, compound) - expected);
          });
          if (phaseSpecific) {
            const tolerance = Math.min(spec.steadyStateTolerance ?? 1e-5, 1e-8);
            cmp(`${unit.id}.${stage}.physicalSpeciesResidual`, sum(residuals), 0, { atol: tolerance * Math.max(1, sum(inlet.map(stream => stream?.molarFlowMolPerS))), rtol: 0 });
            if (spec.mode === 'adiabatic') cmp(`${unit.id}.${stage}.physicalEnergyResidual`, sum(outlet.map(enthalpy)) - sum(inlet.map(enthalpy)) - reactor?.heatDutyKW, 0,
              { atol: tolerance * Math.max(1, Math.abs(sum(inlet.map(energy)))), rtol: 0 });
          }
        }
      }
      cmp(`${unit.id}.reopen.heatDuty`, restored?.heatDutyKW, u?.heatDutyKW, T.heatDutyKW);
      continue;
    }
    if (['equilibrium_reactor', 'gibbs_reactor'].includes(unit.type)) {
      const gibbs = unit.type === 'gibbs_reactor', spec = unit.spec, restored = reopened.units?.[unit.id];
      const mode = { isothermal: 'Isothermic', adiabatic: 'Adiabatic', 'outlet-temperature': 'OutletTemperature' }[spec.mode];
      const set = gibbs ? null : model.reactionSets.find(set => set.id === spec.reactionSetId);
      const liquid = gibbs ? spec.phase === 'liquid' : set.reactionIds.every(id => model.reactions.find(reaction => reaction.id === id).phase === 'liquid');
      const reactiveCompounds = gibbs ? spec.reactiveCompounds : [...new Set(set.reactionIds.flatMap(id =>
        Object.keys(model.reactions.find(reaction => reaction.id === id).stoichiometry)))];
      if (!liquid) cmp(`${unit.id}.inlet.vapor`, ins[0]?.vaporMoleFraction, 1, T.phaseFraction);
      const states = [['solved', u, rb], ['reopen', restored, reopened]];
      if (liquid) states.push(['stored', result?.reopen?.storedReadback?.units?.[unit.id], result?.reopen?.storedReadback ?? {}]);
      for (const [stage, reactor, thermo] of [['input', b, before.thermo], ...states.map(([stage, reactor, readback]) => [stage, reactor, readback.thermo])]) {
        exact(`${unit.id}.${stage}.mode`, reactor?.mode, mode);
        cmp(`${unit.id}.${stage}.pressureDrop`, reactor?.pressureDropPa, spec.pressureDropPa, T.pressurePa);
        if (gibbs) {
          exact(`${unit.id}.${stage}.phase`, reactor?.phase, liquid ? 'Liquid' : 'Vapor');
          exact(`${unit.id}.${stage}.reactiveCompounds`, reactor?.reactiveCompounds?.slice().sort().join('|'), spec.reactiveCompounds.slice().sort().join('|'));
          exact(`${unit.id}.${stage}.algorithm`, reactor?.algorithm, 'lagrange');
        } else {
          if (liquid) {
            exact(`${unit.id}.${stage}.reactionPhase`, reactor?.reactionPhase, 'liquid');
            exact(`${unit.id}.${stage}.internalTolerance`, reactor?.internalTolerance, 1e-18);
            exact(`${unit.id}.${stage}.externalTolerance`, reactor?.externalTolerance, 1e-10);
          }
          exact(`${unit.id}.${stage}.reactionSet`, reactor?.reactionSetId, `AURA_SET_${set.id}`);
          exact(`${unit.id}.${stage}.reactionCount`, reactor?.reactions?.length, set.reactionIds.length);
          for (const id of set.reactionIds) {
            const expected = model.reactions.find(reaction => reaction.id === id), actual = reactor?.reactions?.find(reaction => reaction.id === `AURA_RXN_${id}`);
            const key = `${unit.id}.${stage}.${id}`;
            exact(`${key}.enabled`, actual?.enabled, true); exact(`${key}.base`, actual?.baseCompound, expected.baseCompound);
            exact(`${key}.phase`, actual?.phase, liquid ? 'Liquid' : 'Vapor'); exact(`${key}.basis`, actual?.basis, 'Fugacity');
            cmp(`${key}.Tmin`, actual?.minimumTemperatureK, expected.temperatureRangeK[0], T.temperatureK);
            cmp(`${key}.Tmax`, actual?.maximumTemperatureK, expected.temperatureRangeK[1], T.temperatureK);
            exact(`${key}.compounds`, Object.keys(actual?.stoichiometry ?? {}).sort().join('|'), Object.keys(expected.stoichiometry).sort().join('|'));
            for (const [compound, coefficient] of Object.entries(expected.stoichiometry)) cmp(`${key}.${compound}.coefficient`, actual?.stoichiometry?.[compound], coefficient, T.thermoParameter);
            exact(`${key}.constantMethod`, actual?.equilibriumConstant?.method, expected.equilibriumConstant.method);
            if (expected.equilibriumConstant.method === 'constant') cmp(`${key}.constantValue`, actual?.equilibriumConstant?.value, expected.equilibriumConstant.value, T.thermoParameter);
          }
        }
        for (const compound of model.compounds) {
          const native = getFullNativeCompound(compound).native;
          exact(`${unit.id}.${stage}.${compound}.formationEnthalpyStatus`, thermo?.formationEnthalpyStatus?.[compound], native.formationEnthalpyStatus);
          cmp(`${unit.id}.${stage}.${compound}.formationEnthalpy`, thermo?.formationEnthalpyKJPerKg?.[compound], native.formationEnthalpyKJPerKg, T.thermoParameter);
          const needsGibbs = gibbs ? reactiveCompounds.includes(compound) : set.reactionIds.some(id => {
            const reaction = model.reactions.find(reaction => reaction.id === id);
            return reaction.equilibriumConstant.method === 'gibbs' && (reaction.stoichiometry[compound] ?? 0) !== 0;
          });
          if (needsGibbs) {
            exact(`${unit.id}.${stage}.${compound}.formationGibbsStatus`, thermo?.formationGibbsEnergyStatus?.[compound], native.formationGibbsEnergyStatus);
            cmp(`${unit.id}.${stage}.${compound}.formationGibbs`, thermo?.formationGibbsEnergyKJPerKg?.[compound], native.formationGibbsEnergyKJPerKg, T.thermoParameter);
          }
        }
      }
      for (const [stage, reactor, readback] of states) {
        const inlet = inbound.map(stream => readback.streams?.[stream.id]), outlet = outbound.map(stream => readback.streams?.[stream.id]);
        const phase = liquid ? reactor?.occupiedPhases?.[0] : null;
        const vapor = readback.streams?.[liquid ? phase?.streamId : outbound.find(stream => stream.source.port === 'vapor')?.id];
        const phi = liquid ? phase?.fugacityCoefficients : reactor?.fugacityCoefficients;
        const inletMolarFlow = sum(inlet.map(stream => stream?.molarFlowMolPerS));
        if (liquid) {
          exact(`${unit.id}.${stage}.homogeneousLiquid`, reactor?.occupiedPhases?.length === 1 && [3, 4].includes(phase?.phaseId) && finite(phase?.molarFlowMolPerS) && phase.molarFlowMolPerS > 0, true);
          exact(`${unit.id}.${stage}.phaseOutlet`, outbound.some(stream => stream.id === phase?.streamId), true);
          cmp(`${unit.id}.${stage}.phaseFlow`, phase?.molarFlowMolPerS, vapor?.molarFlowMolPerS, { atol: 1e-8, rtol: 1e-8 });
          for (const compound of model.compounds) cmp(`${unit.id}.${stage}.${compound}.phaseComposition`, phase?.moleFractions?.[compound], vapor?.composition?.[compound]?.moleFraction, T.thermoParameter);
          for (const stream of outlet.filter(stream => stream?.massFlowKgPerS > 1e-12)) {
            cmp(`${unit.id}.${stage}.${stream.tag}.noVapor`, stream.vaporMoleFraction, 0, { atol: 1e-12, rtol: 0 });
            cmp(`${unit.id}.${stage}.${stream.tag}.noSolid`, stream.solidMoleFraction ?? 0, 0, { atol: 1e-12, rtol: 0 });
          }
        }
        cmp(`${unit.id}.${stage}.mass.balance`, sum(outlet.map(stream => stream?.massFlowKgPerS)), sum(inlet.map(stream => stream?.massFlowKgPerS)), liquid ? { atol: 1e-9, rtol: 0 } : T.massFlowKgPerS);
        for (const element of reactionElements(model.compounds)) {
          const atoms = stream => sum(model.compounds.map(compound => molarComponent(stream, compound) * (KNOWN_ELEMENTS[compound]?.[element] ?? 0)));
          cmp(`${unit.id}.${stage}.${element}.balance`, sum(outlet.map(atoms)), sum(inlet.map(atoms)), liquid ? { atol: inletMolarFlow * 1e-8, rtol: 0 } : MOLAR_FLOW);
        }
        const enthalpy = stream => sum([energy(stream), ...model.compounds.map(compound => component(stream, compound) * readback.thermo?.formationEnthalpyKJPerKg?.[compound])]);
        cmp(`${unit.id}.${stage}.energy.formationCorrected`, sum(outlet.map(enthalpy)), sum([...inlet.map(enthalpy), reactor?.heatDutyKW]), liquid ? { atol: inletMolarFlow * 1e-6, rtol: 0 } : T.energyFlowKW);
        for (const stream of outlet.filter(stream => stream?.massFlowKgPerS > 1e-12)) {
          cmp(`${unit.id}.${stage}.pressure`, stream.pressurePa, finite(inlet[0]?.pressurePa) ? inlet[0].pressurePa - spec.pressureDropPa : null, T.pressurePa);
          if (spec.mode !== 'adiabatic') cmp(`${unit.id}.${stage}.temperature`, stream.temperatureK, spec.mode === 'isothermal' ? inlet[0]?.temperatureK : spec.outletTemperatureK, T.temperatureK);
        }
        if (spec.mode === 'adiabatic') cmp(`${unit.id}.${stage}.zeroDuty`, reactor?.heatDutyKW, 0, T.heatDutyKW);
        if (!liquid) cmp(`${unit.id}.${stage}.vapor`, vapor?.vaporMoleFraction, 1, T.phaseFraction);
        cmp(`${unit.id}.${stage}.standardPressure`, reactor?.standardPressurePa, EQUILIBRIUM_STANDARD_PRESSURE_PA, T.pressurePa);
        const moleFractions = liquid ? phase?.moleFractions ?? {} : Object.fromEntries(model.compounds.map(compound => [compound, vapor?.composition?.[compound]?.moleFraction]));
        for (const compound of reactiveCompounds)
          exact(`${unit.id}.${stage}.${compound}.fugacity.positive`, finite(phi?.[compound]) && phi[compound] > 0, true);
        for (const compound of model.compounds.filter(compound => !reactiveCompounds.includes(compound)))
          cmp(`${unit.id}.${stage}.${compound}.inert.balance`, sum(outlet.map(stream => molarComponent(stream, compound))), sum(inlet.map(stream => molarComponent(stream, compound))), MOLAR_FLOW);
        if (gibbs) {
          for (const compound of reactiveCompounds) {
            exact(`${unit.id}.${stage}.${compound}.chemicalPotential.available`, finite(reactor?.chemicalPotentialsRT?.[compound]), true);
            const expected = reactor?.standardChemicalPotentialsRT?.[compound] + Math.log(moleFractions[compound] * phi?.[compound] * vapor?.pressurePa / EQUILIBRIUM_STANDARD_PRESSURE_PA);
            cmp(`${unit.id}.${stage}.${compound}.chemicalPotential`, reactor?.chemicalPotentialsRT?.[compound], expected, T.thermoParameter);
          }
          for (const { compound, residual } of gibbsStationarityResiduals(reactiveCompounds, reactor?.chemicalPotentialsRT ?? {}))
            cmp(`${unit.id}.${stage}.${compound}.gibbsStationarity`, residual, 0, EQUILIBRIUM_LOG);
        } else for (const id of set.reactionIds) {
          const reaction = model.reactions.find(reaction => reaction.id === id), actual = reactor?.reactions?.find(reaction => reaction.id === `AURA_RXN_${id}`);
          const key = `${unit.id}.${stage}.${id}`;
          const lnQ = equilibriumLogQuotient(reaction.stoichiometry, moleFractions, phi ?? {}, vapor?.pressurePa);
          const lnK = reaction.equilibriumConstant.method === 'constant' ? Math.log(reaction.equilibriumConstant.value) :
            -Object.entries(reaction.stoichiometry).reduce((total, [compound, coefficient]) => coefficient === 0 ? total : total + coefficient * reactor?.standardChemicalPotentialsRT?.[compound], 0);
          cmp(`${key}.lnQ.readback`, actual?.lnQ, lnQ, T.thermoParameter);
          cmp(`${key}.lnK.readback`, actual?.lnK, lnK, T.thermoParameter);
          cmp(`${key}.equilibriumResidual`, lnQ - lnK, 0, EQUILIBRIUM_LOG);
          exact(`${key}.temperatureDomain`, finite(vapor?.temperatureK) && computedTemperatureInRange(vapor.temperatureK, reaction.temperatureRangeK), true);
        }
      }
      cmp(`${unit.id}.reopen.heatDuty`, restored?.heatDutyKW, u?.heatDutyKW, T.heatDutyKW);
      if (liquid) {
        const compare = (actual, expected, path, stream) => {
          if (expected === null && actual === 0 && stream && (stream.massFlowKgPerS <= 1e-12 && /\.composition\..*\.(molarFlowMolPerS|massFlowKgPerS)$/.test(path)
            || (stream.solidMassFlowKgPerS ?? 0) <= 1e-12 && /\.solidComposition\..*\.(massFlowKgPerS|massFraction)$/.test(path))) {
            reactionPersistenceChanges.push({ path, solved: expected, loaded: actual, reason: 'Native serialization initializes an unused absent-phase amount to zero.' }); return;
          }
          if (finite(expected)) cmp(path, actual, expected, { atol: 1e-8, rtol: 1e-8 });
          else if (Array.isArray(expected)) { exact(`${path}.length`, actual?.length, expected.length); expected.forEach((value, i) => compare(actual?.[i], value, `${path}.${i}`, stream)); }
          else if (expected && typeof expected === 'object') for (const [key, value] of Object.entries(expected)) compare(actual?.[key], value, `${path}.${key}`, stream);
          else exact(path, actual, expected);
        };
        for (const [stage, reactor, readback] of states.slice(1)) {
          compare(reactor, u, `${unit.id}.${stage}.persistentUnit`);
          for (const edge of [...inbound, ...outbound]) compare(readback.streams?.[edge.id], rb.streams?.[edge.id], `${unit.id}.${stage}.persistentStream.${edge.id}`, rb.streams?.[edge.id]);
        }
      }
      continue;
    }
    if (unit.type === 'conversion_reactor') {
      const restored = reopened.units?.[unit.id];
      const reaction = unit.spec.reaction ?? DEFAULT_REACTION;
      const stoichiometry = Object.fromEntries(Object.entries(reaction.stoichiometry).filter(([, value]) => value !== 0));
      cmp(`${unit.id}.inlet.vapor`, ins[0]?.vaporMoleFraction, 1, T.phaseFraction);
      for (const [stage, reactor] of [['input', b], ['solved', u], ['reopen', restored]]) {
        exact(`${unit.id}.${stage}.mode`, reactor?.mode, 'Isothermic');
        cmp(`${unit.id}.${stage}.pressureDrop`, reactor?.pressureDropPa, unit.spec.pressureDropPa, T.pressurePa);
        cmp(`${unit.id}.${stage}.conversionPercent`, reactor?.conversionPercent, unit.spec.conversionPercent, T.thermoParameter);
        exact(`${unit.id}.${stage}.reactionSet`, reactor?.reactionSetId, `FORMA_SET_${unit.id}`);
        exact(`${unit.id}.${stage}.reaction.enabled`, reactor?.reaction?.enabled, true);
        exact(`${unit.id}.${stage}.reaction.baseCompound`, reactor?.reaction?.baseCompound, reaction.baseCompound);
        exact(`${unit.id}.${stage}.reaction.phase`, reactor?.reaction?.phase, 'Vapor');
        cmp(`${unit.id}.${stage}.reaction.conversionPercent`, reactor?.reaction?.conversionPercent, unit.spec.conversionPercent, T.thermoParameter);
        exact(`${unit.id}.${stage}.reaction.compounds`, Object.keys(reactor?.reaction?.stoichiometry ?? {}).sort().join('|'), Object.keys(stoichiometry).sort().join('|'));
        for (const [compound, coefficient] of Object.entries(stoichiometry))
          cmp(`${unit.id}.${stage}.reaction.${compound}.coefficient`, reactor?.reaction?.stoichiometry?.[compound], coefficient, T.thermoParameter);
      }
      cmp(`${unit.id}.mass.balance`, sum(outs.map((s) => s?.massFlowKgPerS)), sum(ins.map((s) => s?.massFlowKgPerS)), T.massFlowKgPerS);
      for (const [stage, reactor] of [['solved', u], ['reopen', restored]])
        cmp(`${unit.id}.${stage}.actualConversion`, finite(reactor?.actualConversionPercent) ? reactor.actualConversionPercent / 100 : null, unit.spec.conversionPercent / 100, T.massFraction);
      const baseIn = sum(ins.map((s) => molarComponent(s, reaction.baseCompound)));
      const extent = finite(baseIn) ? baseIn * unit.spec.conversionPercent / 100 / -stoichiometry[reaction.baseCompound] : null;
      for (const compound of model.compounds) {
        const incoming = sum(ins.map((s) => molarComponent(s, compound)));
        const outgoing = sum(outs.map((s) => molarComponent(s, compound)));
        const coefficient = stoichiometry[compound] ?? 0;
        const expected = finite(incoming) && finite(extent) ? incoming + coefficient * extent : null;
        exact(`${unit.id}.${compound}.stoichiometry.nonnegative`, finite(expected) && expected >= 0, true);
        cmp(`${unit.id}.${compound}.stoichiometry`, outgoing, expected, MOLAR_FLOW);
      }
      for (const compound of model.compounds) {
        const formation = before.thermo?.formationEnthalpyKJPerKg?.[compound];
        exact(`${unit.id}.thermo.${compound}.formation.available`, finite(formation), true);
        for (const [stage, thermo] of [['solved', rb.thermo], ['reopen', reopened.thermo]]) {
          cmp(`${unit.id}.thermo.${compound}.${stage}.formation`, thermo?.formationEnthalpyKJPerKg?.[compound], formation, T.thermoParameter);
          for (const element of reactionElements(model.compounds))
            exact(`${unit.id}.thermo.${compound}.${stage}.${element}`, thermo?.elementCounts?.[compound]?.[element], before.thermo?.elementCounts?.[compound]?.[element]);
        }
        for (const element of reactionElements(model.compounds)) {
          const atoms = before.thermo?.elementCounts?.[compound]?.[element];
          exact(`${unit.id}.thermo.${compound}.${element}.available`, Number.isInteger(atoms) && atoms >= 0, true);
          exact(`${unit.id}.thermo.${compound}.${element}.identity`, atoms, KNOWN_ELEMENTS[compound]?.[element] ?? 0);
        }
      }
      for (const element of reactionElements(model.compounds)) {
        const atomFlow = (stream) => sum(model.compounds.map((compound) => {
          const moles = molarComponent(stream, compound), atoms = rb.thermo?.elementCounts?.[compound]?.[element];
          return finite(moles) && finite(atoms) ? moles * atoms : null;
        }));
        cmp(`${unit.id}.${element}.element.balance`, sum(outs.map(atomFlow)), sum(ins.map(atomFlow)), MOLAR_FLOW);
      }
      // DWSIM's stream enthalpy excludes standard formation enthalpy.
      // Include that chemical contribution before comparing reactor heat duty.
      const totalEnthalpyFlow = (stream) => sum([energy(stream), ...model.compounds.map((compound) => {
        const mass = component(stream, compound), formation = rb.thermo?.formationEnthalpyKJPerKg?.[compound];
        return finite(mass) && finite(formation) ? mass * formation : null;
      })]);
      cmp(`${unit.id}.energy.formationCorrected`, sum(outs.map(totalEnthalpyFlow)), sum([...ins.map(totalEnthalpyFlow), u?.heatDutyKW]), T.energyFlowKW);
      for (const [index, stream] of outbound.entries()) {
        if (finite(outs[index]?.massFlowKgPerS) && outs[index].massFlowKgPerS > 1e-12) {
          cmp(`${stream.id}.reactor.temperature`, outs[index]?.temperatureK, ins[0]?.temperatureK, T.temperatureK);
          cmp(`${stream.id}.reactor.pressure`, outs[index]?.pressurePa, finite(ins[0]?.pressurePa) ? ins[0].pressurePa - unit.spec.pressureDropPa : null, T.pressurePa);
        }
      }
      cmp(`${unit.id}.reopen.heatDuty`, restored?.heatDutyKW, u?.heatDutyKW, T.heatDutyKW);
      continue;
    }
    if (unit.type === 'heat_exchanger') {
      const temperatureSpecified = ['hot_outlet_temperature', 'area'].includes(unit.spec.mode);
      const nativeMode = unit.spec.mode === 'ua' ? 'CalcBothTemp_UA' : unit.spec.mode === 'area' ? 'CalcArea' : temperatureSpecified ? 'CalcTempColdOut' : 'CalcBothTemp';
      exact(`${unit.id}.input.mode`, b?.mode, nativeMode);
      if (unit.spec.mode === 'ua') {
        cmp(`${unit.id}.input.area`, b?.areaM2, unit.spec.areaM2, T.thermoParameter);
      } else if (temperatureSpecified) {
        cmp(`${unit.id}.input.hotOutletTemperature`, b?.hotOutletTemperatureK, unit.spec.hotOutletTemperatureK, T.temperatureK);
        cmp(`${unit.id}.target.hotOutletTemperature`, u?.hotOutletTemperatureK, unit.spec.hotOutletTemperatureK, T.temperatureK);
        exact(`${unit.id}.heatDuty.positive`, finite(u?.heatDutyKW) && u.heatDutyKW > 0, true);
      } else {
        cmp(`${unit.id}.input.heatDuty`, b?.heatDutyKW, unit.spec.heatDutyW / 1000, T.heatDutyKW);
        cmp(`${unit.id}.heatDuty`, u?.heatDutyKW, unit.spec.heatDutyW / 1000, T.heatDutyKW);
      }
      cmp(`${unit.id}.input.heatLoss`, b?.heatLossKW, 0, T.heatDutyKW);
      exact(`${unit.id}.reopen.mode`, reopened.units?.[unit.id]?.mode, nativeMode);
      cmp(`${unit.id}.reopen.heatDuty`, reopened.units?.[unit.id]?.heatDutyKW, u?.heatDutyKW, T.heatDutyKW);
      cmp(`${unit.id}.reopen.heatLoss`, reopened.units?.[unit.id]?.heatLossKW, 0, T.heatDutyKW);
      const sideStream = (side, direction) => {
        const edge = (direction === 'in' ? inbound : outbound).find((s) => s[direction === 'in' ? 'target' : 'source'].port === `${side}_${direction}`);
        return rb.streams?.[edge?.id];
      };
      const hotIn = sideStream('hot', 'in'), coldIn = sideStream('cold', 'in');
      exact(`${unit.id}.hotCold.assignment`, finite(hotIn?.temperatureK) && finite(coldIn?.temperatureK) && hotIn.temperatureK > coldIn.temperatureK, true);
      const hotOut = sideStream('hot', 'out'), coldOut = sideStream('cold', 'out');
      if (['ua', 'area'].includes(unit.spec.mode)) {
        const coCurrent = unit.spec.flowDirection === 'co-current';
        cmp(`${unit.id}.input.U`, b?.overallCoefficientWPerM2K, unit.spec.overallCoefficientWPerM2K, T.thermoParameter);
        for (const [label, exchanger, readback] of [['solved', u, rb], ['reopen', reopened.units?.[unit.id], reopened]]) {
          const temperatures = (side, direction) => {
            const edge = model.streams.find(stream => stream[direction === 'in' ? 'target' : 'source'].unitId === unit.id
              && stream[direction === 'in' ? 'target' : 'source'].port === `${side}_${direction}`);
            return readback.streams?.[edge?.id]?.temperatureK;
          };
          const a = temperatures('hot', 'in') - temperatures('cold', coCurrent ? 'in' : 'out');
          const c = temperatures('hot', 'out') - temperatures('cold', coCurrent ? 'out' : 'in');
          const lmtd = a === c ? a : (a - c) / Math.log(a / c);
          exact(`${unit.id}.${label}.flowDirection`, exchanger?.flowDirection, coCurrent ? 'CoCurrent' : 'CounterCurrent');
          exact(`${unit.id}.${label}.endApproaches`, finite(a) && finite(c) && a > 0 && c > 0, true);
          cmp(`${unit.id}.${label}.U`, exchanger?.overallCoefficientWPerM2K, unit.spec.overallCoefficientWPerM2K, T.thermoParameter);
          exact(`${unit.id}.${label}.area.positive`, finite(exchanger?.areaM2) && exchanger.areaM2 > 0, true);
          if (unit.spec.mode === 'ua') cmp(`${unit.id}.${label}.area`, exchanger?.areaM2, unit.spec.areaM2, T.thermoParameter);
          else cmp(`${unit.id}.${label}.area.reopen`, exchanger?.areaM2, u?.areaM2, T.thermoParameter);
          cmp(`${unit.id}.${label}.LMTD`, exchanger?.lmtdK, lmtd, T.temperatureK);
          cmp(`${unit.id}.${label}.UA-equation`, exchanger?.heatDutyKW,
            exchanger?.overallCoefficientWPerM2K * exchanger?.areaM2 * lmtd / 1000, T.energyFlowKW);
        }
      }
      if (temperatureSpecified) {
        cmp(`${unit.id}.hot.target.temperature`, hotOut?.temperatureK, unit.spec.hotOutletTemperatureK, T.temperatureK);
        exact(`${unit.id}.hot.cooling`, finite(hotOut?.temperatureK) && finite(hotIn?.temperatureK) && hotOut.temperatureK < hotIn.temperatureK, true);
      }
      exact(`${unit.id}.hotEnd.approach`, finite(hotIn?.temperatureK) && finite(coldOut?.temperatureK)
        && hotIn.temperatureK - coldOut.temperatureK >= -T.temperatureK.atol, true);
      exact(`${unit.id}.coldEnd.approach`, finite(hotOut?.temperatureK) && finite(coldIn?.temperatureK)
        && hotOut.temperatureK - coldIn.temperatureK >= -T.temperatureK.atol, true);
      for (const side of ['hot', 'cold']) {
        const inlet = sideStream(side, 'in'), outlet = sideStream(side, 'out');
        const drop = `${side}PressureDropPa`, nativeTemperature = `${side}OutletTemperatureK`;
        cmp(`${unit.id}.${side}.input.pressureDrop`, b?.[drop], unit.spec[drop], T.pressurePa);
        cmp(`${unit.id}.${side}.pressure`, outlet?.pressurePa, inlet?.pressurePa - unit.spec[drop], T.pressurePa);
        cmp(`${unit.id}.${side}.mass.balance`, outlet?.massFlowKgPerS, inlet?.massFlowKgPerS, T.massFlowKgPerS);
        for (const compound of model.compounds) cmp(`${unit.id}.${side}.${compound}.balance`, component(outlet, compound), component(inlet, compound), T.massFlowKgPerS);
        const sign = side === 'hot' ? -1 : 1;
        const incomingEnergy = energy(inlet), outgoingEnergy = energy(outlet);
        const expectedDuty = temperatureSpecified || unit.spec.mode === 'ua' ? u?.heatDutyKW : unit.spec.heatDutyW / 1000;
        cmp(`${unit.id}.${side}.energy.transfer`, finite(outgoingEnergy) && finite(incomingEnergy) ? outgoingEnergy - incomingEnergy : null, finite(expectedDuty) ? sign * expectedDuty : null, T.energyFlowKW);
        cmp(`${unit.id}.${side}.native.temperature`, u?.[nativeTemperature], outlet?.temperatureK, T.temperatureK);
        cmp(`${unit.id}.${side}.reopen.pressureDrop`, reopened.units?.[unit.id]?.[drop], unit.spec[drop], T.pressurePa);
        cmp(`${unit.id}.${side}.reopen.temperature`, reopened.units?.[unit.id]?.[nativeTemperature], u?.[nativeTemperature], T.temperatureK);
      }
      cmp(`${unit.id}.energy.balance`, sum(outs.map(energy)), sum(ins.map(energy)), T.energyFlowKW);
      continue;
    }
    cmp(`${unit.id}.mass.balance`, sum(outs.map((s) => s?.massFlowKgPerS)), sum(ins.map((s) => s?.massFlowKgPerS)), T.massFlowKgPerS);
    for (const c of model.compounds) cmp(`${unit.id}.${c}.balance`, sum(outs.map((s) => component(s, c))), sum(ins.map((s) => component(s, c))), T.massFlowKgPerS);
    const addedEnergy = unit.type === 'heater' || unit.type === 'three_phase_separator' && unit.spec.mode === 'temperature-pressure' ? u?.heatDutyKW : ['pump', 'compressor'].includes(unit.type) ? u?.powerKW
      : unit.type === 'expander' && finite(u?.powerKW) ? -u.powerKW : 0;
    cmp(`${unit.id}.energy.balance`, sum(outs.map(energy)), sum([...ins.map(energy), addedEnergy]), T.energyFlowKW);
    if (['compressor', 'expander'].includes(unit.type)) {
      exact(`${unit.id}.inlet.gas`, finite(ins[0]?.vaporMoleFraction) && ins[0].vaporMoleFraction >= 0.999, true);
      for (const [stage, state] of [['input', b], ['solved', u], ['reopen', reopened.units?.[unit.id]]]) {
        exact(`${unit.id}.${stage}.mode`, state?.mode, 'OutletPressure');
        exact(`${unit.id}.${stage}.processPath`, state?.processPath, 'Adiabatic');
        cmp(`${unit.id}.${stage}.efficiency`, state?.efficiencyPercent, unit.spec.efficiencyPercent, T.massFraction);
        cmp(`${unit.id}.${stage}.outletPressure`, state?.outletPressurePa, unit.spec.outletPressurePa, T.pressurePa);
      }
      cmp(`${unit.id}.outlet.pressure`, outs[0]?.pressurePa, unit.spec.outletPressurePa, T.pressurePa);
      exact(`${unit.id}.pressure.direction`, finite(outs[0]?.pressurePa) && finite(ins[0]?.pressurePa)
        && (unit.type === 'compressor' ? outs[0].pressurePa > ins[0].pressurePa : outs[0].pressurePa < ins[0].pressurePa), true);
      exact(`${unit.id}.power.positive`, finite(u?.powerKW) && u.powerKW > 0, true);
      cmp(`${unit.id}.native.temperature`, u?.outletTemperatureK, outs[0]?.temperatureK, T.temperatureK);
      cmp(`${unit.id}.reopen.power`, reopened.units?.[unit.id]?.powerKW, u?.powerKW, T.heatDutyKW);
      cmp(`${unit.id}.reopen.temperature`, reopened.units?.[unit.id]?.outletTemperatureK, u?.outletTemperatureK, T.temperatureK);
    } else if (unit.type === 'recycle') {
      for (const key of ['temperatureK', 'pressurePa', 'massFlowKgPerS']) cmp(`${unit.id}.initial.${key}`, b?.initialValues?.[key], unit.spec.initial[key], T[key]);
      for (const compound of model.compounds) cmp(`${unit.id}.initial.${compound}`, b?.initialValues?.massFractions?.[compound], unit.spec.initial.massFractions[compound], T.massFraction);
      for (const [stage, state] of [['input', b], ['solved', u], ['reopen', reopened.units?.[unit.id]]]) {
        exact(`${unit.id}.${stage}.maximumIterations`, state?.maximumIterations, unit.spec.maximumIterations);
        exact(`${unit.id}.${stage}.acceleration`, state?.accelerationMethod, 'None');
        exact(`${unit.id}.${stage}.legacyMode`, state?.legacyMode, true);
        for (const [key, specKey] of [['temperatureK', 'temperatureToleranceK'], ['pressurePa', 'pressureTolerancePa'], ['massFlowKgPerS', 'massFlowToleranceKgPerS']]) {
          cmp(`${unit.id}.${stage}.tolerance.${key}`, state?.tolerances?.[key], unit.spec[specKey], T.thermoParameter);
          if (stage !== 'input') exact(`${unit.id}.${stage}.residual.${key}`, finite(state?.residuals?.[key]) && Math.abs(state.residuals[key]) <= unit.spec[specKey], true);
        }
        if (stage !== 'input') {
          exact(`${unit.id}.${stage}.converged`, state?.converged, true);
          exact(`${unit.id}.${stage}.iterations`, Number.isInteger(state?.iterationsTaken) && state.iterationsTaken >= 0 && state.iterationsTaken <= unit.spec.maximumIterations, true);
        }
      }
      cmp(`${unit.id}.temperature.continuity`, outs[0]?.temperatureK, ins[0]?.temperatureK, T.temperatureK);
      cmp(`${unit.id}.pressure.continuity`, outs[0]?.pressurePa, ins[0]?.pressurePa, T.pressurePa);
    } else if (unit.type === 'splitter') {
      for (const [stage, state] of [['input', b], ['solved', u], ['reopen', reopened.units?.[unit.id]]]) {
        exact(`${unit.id}.${stage}.mode`, state?.mode, 'SplitRatios');
        cmp(`${unit.id}.${stage}.splitFraction`, state?.splitFraction, unit.spec.splitFraction, T.massFraction);
        for (const [i, fraction] of [unit.spec.splitFraction, 1 - unit.spec.splitFraction, 0].entries())
          cmp(`${unit.id}.${stage}.ratio${i + 1}`, state?.splitRatios?.[i], fraction, T.massFraction);
      }
      for (const edge of outbound) {
        const fraction = edge.source.port === 'out1' ? unit.spec.splitFraction : 1 - unit.spec.splitFraction;
        const outlet = rb.streams?.[edge.id], inlet = ins[0];
        cmp(`${edge.id}.split.mass`, outlet?.massFlowKgPerS, finite(inlet?.massFlowKgPerS) ? inlet.massFlowKgPerS * fraction : null, T.massFlowKgPerS);
        cmp(`${edge.id}.split.moles`, outlet?.molarFlowMolPerS, finite(inlet?.molarFlowMolPerS) ? inlet.molarFlowMolPerS * fraction : null, MOLAR_FLOW);
        if (finite(outlet?.massFlowKgPerS) && outlet.massFlowKgPerS > 1e-12) {
          cmp(`${edge.id}.split.temperature`, outlet.temperatureK, inlet?.temperatureK, T.temperatureK);
          cmp(`${edge.id}.split.pressure`, outlet.pressurePa, inlet?.pressurePa, T.pressurePa);
          cmp(`${edge.id}.split.enthalpy`, outlet.enthalpyKJPerKg, inlet?.enthalpyKJPerKg, { atol: 0.01, rtol: 1e-6 });
          for (const compound of model.compounds) cmp(`${edge.id}.split.${compound}.composition`, outlet.massFractions?.[compound], inlet?.massFractions?.[compound], T.massFraction);
        }
      }
    } else if (unit.type === 'solids_separator') {
      for (const [label, state] of [['input', b], ['solved', u], ['reopen', reopened.units?.[unit.id]]])
        for (const key of ['solidRecoveryPercent', 'liquidRecoveryPercent']) cmp(`${unit.id}.${label}.${key}`, state?.[key], unit.spec[key], T.thermoParameter);
      const inlet = ins[0];
      for (const edge of outbound) {
        const outlet = rb.streams?.[edge.id], cake = edge.source.port === 'solids';
        const solidShare = (cake ? unit.spec.solidRecoveryPercent : 100 - unit.spec.solidRecoveryPercent) / 100;
        const liquidShare = (cake ? 100 - unit.spec.liquidRecoveryPercent : unit.spec.liquidRecoveryPercent) / 100;
        cmp(`${edge.id}.capture.solid`, outlet?.solidMassFlowKgPerS, finite(inlet?.solidMassFlowKgPerS) ? inlet.solidMassFlowKgPerS * solidShare : null, T.massFlowKgPerS);
        cmp(`${edge.id}.capture.liquid`, outlet?.liquidMassFlowKgPerS, finite(inlet?.liquidMassFlowKgPerS) ? inlet.liquidMassFlowKgPerS * liquidShare : null, T.massFlowKgPerS);
        if (outlet?.massFlowKgPerS > 1e-12) {
          cmp(`${edge.id}.separation.temperature`, outlet.temperatureK, inlet?.temperatureK, T.temperatureK);
          cmp(`${edge.id}.separation.pressure`, outlet.pressurePa, inlet?.pressurePa, T.pressurePa);
        }
      }
    } else if (unit.type === 'heater') {
      cmp(`${unit.id}.input.efficiency`, b?.efficiencyPercent, 100, T.massFraction);
      exact(`${unit.id}.input.mode`, b?.mode, unit.spec.mode === 'heat_duty' ? 'HeatAdded' : 'OutletTemperature');
      cmp(`${unit.id}.input.pressureDrop`, b?.pressureDropPa, unit.spec.pressureDropPa, T.pressurePa);
      cmp(`${unit.id}.pressureDrop`, outs[0]?.pressurePa, finite(ins[0]?.pressurePa) ? ins[0].pressurePa - unit.spec.pressureDropPa : null, T.pressurePa);
      if (unit.spec.mode === 'outlet_temperature') {
        cmp(`${unit.id}.input.temperature`, b?.outletTemperatureK, unit.spec.outletTemperatureK, T.temperatureK);
        cmp(`${unit.id}.outletTemperature`, outs[0]?.temperatureK, unit.spec.outletTemperatureK, T.temperatureK);
      } else {
        cmp(`${unit.id}.input.heatDuty`, b?.heatDutyKW, unit.spec.heatDutyW / 1000, T.heatDutyKW);
        cmp(`${unit.id}.heatDuty`, u?.heatDutyKW, unit.spec.heatDutyW / 1000, T.heatDutyKW);
      }
      cmp(`${unit.id}.reopen.heatDuty`, reopened.units?.[unit.id]?.heatDutyKW, u?.heatDutyKW, T.heatDutyKW);
    } else if (unit.type === 'pump') {
      exact(`${unit.id}.inlet.liquid`, finite(ins[0]?.vaporMoleFraction) && ins[0].vaporMoleFraction <= 0.001, true);
      const pressureSpecified = unit.spec.mode === 'outlet_pressure';
      exact(`${unit.id}.input.mode`, b?.mode, pressureSpecified ? 'OutletPressure' : 'Delta_P');
      cmp(`${unit.id}.input.efficiency`, b?.efficiencyPercent, unit.spec.efficiencyPercent, T.massFraction);
      const pressureKey = pressureSpecified ? 'outletPressurePa' : 'pressureIncreasePa';
      cmp(`${unit.id}.input.${pressureKey}`, b?.[pressureKey], unit.spec[pressureKey], T.pressurePa);
      const outletPressure = pressureSpecified ? unit.spec.outletPressurePa : ins[0]?.pressurePa + unit.spec.pressureIncreasePa;
      cmp(`${unit.id}.outletPressure`, outs[0]?.pressurePa, outletPressure, T.pressurePa);
      exact(`${unit.id}.power.positive`, finite(u?.powerKW) && u.powerKW > 0, true);
      cmp(`${unit.id}.reopen.power`, reopened.units?.[unit.id]?.powerKW, u?.powerKW, T.heatDutyKW);
      cmp(`${unit.id}.reopen.efficiency`, reopened.units?.[unit.id]?.efficiencyPercent, unit.spec.efficiencyPercent, T.massFraction);
    } else if (unit.type === 'valve') {
      const pressureSpecified = unit.spec.mode === 'outlet_pressure';
      const mode = pressureSpecified ? 'OutletPressure' : 'DeltaP';
      const key = pressureSpecified ? 'outletPressurePa' : 'pressureDropPa';
      exact(`${unit.id}.input.mode`, b?.mode, mode);
      cmp(`${unit.id}.input.${key}`, b?.[key], unit.spec[key], T.pressurePa);
      const outlet = pressureSpecified ? unit.spec.outletPressurePa : ins[0]?.pressurePa - unit.spec.pressureDropPa;
      cmp(`${unit.id}.outletPressure`, outs[0]?.pressurePa, outlet, T.pressurePa);
      cmp(`${unit.id}.native.outletPressure`, u?.outletPressurePa, outs[0]?.pressurePa, T.pressurePa);
      cmp(`${unit.id}.native.pressureDrop`, u?.pressureDropPa, ins[0]?.pressurePa - outs[0]?.pressurePa, T.pressurePa);
      exact(`${unit.id}.pressure.decreases`, finite(outs[0]?.pressurePa) && outs[0].pressurePa > 0 && outs[0].pressurePa < ins[0]?.pressurePa, true);
      cmp(`${unit.id}.enthalpy`, outs[0]?.enthalpyKJPerKg, ins[0]?.enthalpyKJPerKg, { atol: 0.01, rtol: 1e-6 });
      exact(`${unit.id}.reopen.mode`, reopened.units?.[unit.id]?.mode, mode);
      for (const field of ['outletPressurePa', 'pressureDropPa']) cmp(`${unit.id}.reopen.${field}`, reopened.units?.[unit.id]?.[field], u?.[field], T.pressurePa);
    } else if (unit.type === 'mixer') {
      exact(`${unit.id}.input.pressureBehavior`, b?.pressureBehavior, 'Minimum');
      cmp(`${unit.id}.pressure`, outs[0]?.pressurePa, ins.every((s) => finite(s?.pressurePa)) ? Math.min(...ins.map((s) => s.pressurePa)) : null, T.pressurePa);
    } else if (unit.type === 'three_phase_separator' && unit.spec.mode === 'temperature-pressure') {
      for (const [label, separator] of [['input', b], ['solved', u], ['reopen', reopened.units?.[unit.id]]]) {
        exact(`${unit.id}.${label}.overrideTemperature`, separator?.overrideTemperature, true);
        exact(`${unit.id}.${label}.overridePressure`, separator?.overridePressure, true);
        for (const [field, key] of [['specifiedTemperatureK', 'temperatureK'], ['specifiedPressurePa', 'pressurePa']])
          cmp(`${unit.id}.${label}.${field}`, separator?.[field], unit.spec[key], T[key]);
        if (label !== 'input') {
          cmp(`${unit.id}.${label}.actualTemperature`, separator?.actualTemperatureK, unit.spec.temperatureK, T.temperatureK);
          cmp(`${unit.id}.${label}.actualPressure`, separator?.actualPressurePa, unit.spec.pressurePa, T.pressurePa);
          exact(`${unit.id}.${label}.connectedEnergyFinite`, finite(separator?.energyStreamDutyKW), true);
        }
      }
      cmp(`${unit.id}.reopen.duty`, reopened.units?.[unit.id]?.heatDutyKW, u?.heatDutyKW, T.heatDutyKW);
      for (const [i, stream] of outbound.entries()) if (finite(outs[i]?.massFlowKgPerS) && outs[i].massFlowKgPerS > 1e-12) {
        cmp(stream.id + '.separator.temperature', outs[i]?.temperatureK, unit.spec.temperatureK, T.temperatureK);
        cmp(stream.id + '.separator.pressure', outs[i]?.pressurePa, unit.spec.pressurePa, T.pressurePa);
        cmp(stream.id + '.separator.phase', outs[i]?.vaporMoleFraction, stream.source.port === 'vapor' ? 1 : 0, T.phaseFraction);
      }
    } else if (['flash', 'three_phase_separator'].includes(unit.type)) {
      exact(`${unit.id}.input.mode`, ['Legacy', 'Adiabatic'].includes(b?.mode), true);
      exact(`${unit.id}.input.pressureBehavior`, b?.pressureBehavior, 'Minimum');
      exact(`${unit.id}.input.overrideTemperature`, b?.overrideTemperature, false);
      exact(`${unit.id}.input.overridePressure`, b?.overridePressure, false);
      cmp(`${unit.id}.input.heatDuty`, b?.heatDutyKW, 0, T.heatDutyKW);
      for (const [i, stream] of outbound.entries()) {
        if (finite(outs[i]?.massFlowKgPerS) && outs[i].massFlowKgPerS > 1e-12) {
          cmp(`${stream.id}.flash.pressure`, outs[i]?.pressurePa, ins[0]?.pressurePa, T.pressurePa);
          cmp(`${stream.id}.flash.phase`, outs[i]?.vaporMoleFraction, stream.source.port === 'vapor' ? 1 : 0, T.phaseFraction);
        }
      }
    }
  }
  return { ...summarizeM2Checks(checks), ...(reactionPersistenceChanges.length ? { reactionPersistenceChanges } : {}), separationDiagnostics: model.units.filter(unit => unit.type === 'absorption_column').map(unit => ({
    unitId: unit.id, phaseAccuracy: unit.spec.mode === 'liquid-liquid' ? 'TWO_LIQUID_RESIDUALS_CHECKED_GLOBAL_STABILITY_UNQUALIFIED' : 'UNQUALIFIED_RAW_RESIDUALS_RETAINED',
    solved: rb.units?.[unit.id]?.stageResiduals, reopened: reopened.units?.[unit.id]?.stageResiduals,
  })) };

}
