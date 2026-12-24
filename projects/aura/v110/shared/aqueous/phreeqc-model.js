import { parseFormula } from '../chemistry/formula.js';

export function indexDatabase(text) {
  const masters = {}, phases = {}, interactions = [], lines = text.split(/\r?\n/);
  let section = '', previous = '', parameter = '', activityModel = 'ion-association';
  for (const raw of lines) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    if (/^[A-Z][A-Z_]+(?:\s|$)/.test(line)) {
      section = line.split(/\s/)[0]; previous = ''; parameter = '';
      if (['PITZER', 'SIT'].includes(section)) activityModel = section.toLowerCase();
      continue;
    }
    if (section === 'SOLUTION_MASTER_SPECIES') {
      const [element, species, alkalinity, formula, weight] = line.split(/\s+/);
      masters[element] = { species, formula, weight: weight === undefined ? null : Number(weight) };
    }
    if (section === 'PHASES') {
      if (line.includes('=') && previous) {
        const formula = line.split('=')[0].trim();
        phases[previous] = { formula, reaction: line, parsedFormula: parseFormula(formula.replaceAll(':', '·')) };
      }
      previous = line.includes('=') || /^-/.test(line) ? '' : line.split(/\s+/)[0];
    }
    if (['PITZER', 'SIT'].includes(section)) {
      if (line.startsWith('-')) { parameter = line.split(/\s+/)[0].slice(1).toLowerCase(); continue; }
      const fields = line.split(/\s+/), firstValue = fields.findIndex(value => Number.isFinite(Number(value)));
      if (parameter && firstValue > 0) interactions.push({ parameter, species: fields.slice(0, firstValue),
        coefficients: fields.slice(firstValue).map(Number) });
    }
  }
  return { masters, phases, activityModel, interactions };
}

export function compileEquilibrium(request, database) {
  const { solution, phases = [] } = request;
  const entries = Object.entries(solution.totalsMolPerKgWater);
  for (const [element, amount] of entries) {
    if (!Object.hasOwn(database.masters, element)) throw new Error(`Database has no master species for ${element}.`);
    if (!Number.isFinite(amount) || amount < 0) throw new Error(`${element}: specify a nonnegative molality.`);
  }
  for (const phase of phases) {
    if (!Object.hasOwn(database.phases, phase.name)) throw new Error(`Database has no phase record for ${phase.name}.`);
    if (!Number.isFinite(phase.targetSaturationIndex) || !Number.isFinite(phase.amountMol) || phase.amountMol < 0)
      throw new Error(`${phase.name}: specify a finite saturation index and nonnegative phase amount.`);
  }
  if (!(solution.temperatureK > 0) || !Number.isFinite(solution.temperatureK) || !(solution.pressurePa > 0) ||
      !Number.isFinite(solution.pressurePa) || !(solution.waterKg > 0) || !Number.isFinite(solution.waterKg) || !Number.isFinite(solution.pH))
    throw new Error('Specify positive temperature, absolute pressure and water mass, and finite pH.');
  if (!['pH', 'none'].includes(solution.chargeBalance)) throw new Error('Charge balance must be pH or none.');
  const phaseNames = phases.map(phase => phase.name);
  const totals = [...new Set([...entries.flatMap(([element]) => [element, element.split('(')[0]]), ...phaseNames.flatMap(name =>
    Object.keys(database.phases[name].parsedFormula.elements ?? {}).filter(element => !['H', 'O'].includes(element) && Object.hasOwn(database.masters, element)))])];
  const output = `SELECTED_OUTPUT 1
  -file result.sel
  -high_precision true
  -reset false
  -solution true
  -pH true
  -temperature true
  -ionic_strength true
  -charge_balance true
  -water true
${totals.length ? '  -totals ' + totals.join(' ') : ''}
${phaseNames.length ? '  -equilibrium_phases ' + phaseNames.join(' ') + '\n  -saturation_indices ' + phaseNames.join(' ') : ''}
USER_PUNCH 1
  -headings Density_kg_m3 Water_activity Volume_L Total_H_mol Total_O_mol Pressure_Pa Water_mol
  -start
  10 PUNCH RHO*1000, ACT("H2O"), SOLN_VOL, TOTMOLE("H"), TOTMOLE("O"), PRESSURE*101325, TOTMOLE("water")
  -end
SELECTED_OUTPUT 2
  -file species.sel
  -high_precision true
  -reset false
USER_PUNCH 2
  -headings Species_count
  -start
  10 total = SYS("aq", count, names$, types$, moles, 1)
  20 PUNCH count
  30 FOR i = 1 TO count
  40 type$ = SPECIES_FORMULA$(names$(i), nc, elements$, coefficients)
  50 charge = 0
  60 FOR j = 1 TO nc
  70 IF elements$(j) = "charge" THEN charge = coefficients(j)
  80 NEXT j
  90 PUNCH names$(i), moles(i), MOL(names$(i)), ACT(names$(i)), charge, nc
  100 FOR j = 1 TO nc
  110 PUNCH elements$(j), coefficients(j)
  120 NEXT j
  130 NEXT i
  -end
`;
  const input = `SOLUTION 1
  temp ${solution.temperatureK - 273.15}
  pressure ${solution.pressurePa / 101325}
  units mol/kgw
  pH ${solution.pH}${solution.chargeBalance === 'pH' ? ' charge' : ''}
  -water ${solution.waterKg}
${entries.map(([element, amount]) => `  ${element} ${amount}`).join('\n')}
${phases.length ? 'EQUILIBRIUM_PHASES 1\n' + phases.map(phase => `  ${phase.name} ${phase.targetSaturationIndex} ${phase.amountMol}`).join('\n') : ''}
${output}SAVE solution 1
${phases.length ? 'SAVE equilibrium_phases 1\n' : ''}END
DUMP
  -solution 1
${phases.length ? '  -equilibrium_phases 1\n' : ''}END
`;
  const dumpSelection = `DUMP\n  -solution 1\n${phases.length ? '  -equilibrium_phases 1\n' : ''}END\n`;
  return { input, reopen: dump => `${dump}\n${dumpSelection}`,
    closedBatch: dump => `${dump}\n${output}RUN_CELLS\n  -cells 1\nEND\n` };
}

