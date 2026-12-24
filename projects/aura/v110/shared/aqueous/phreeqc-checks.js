export function readPhreeqcState(output, row = output.rows.at(-1)) {
  const values = Object.fromEntries(output.headings.map((heading, index) => [heading, row[index]]));
  const waterKg = values.mass_H2O;
  const totalsMol = Object.fromEntries(output.headings.filter(heading => heading.endsWith('(mol/kgw)'))
    .map(heading => [heading.replace(/\(mol\/kgw\)$/, ''), values[heading] * waterKg]));
  return { values, waterKg, totalsMol, temperatureK: values['temp(C)'] + 273.15, pH: values.pH,
    ionicStrengthMolPerKgWater: values.mu, densityKgPerM3: values.Density_kg_m3,
    waterActivity: values.Water_activity, volumeM3: values.Volume_L / 1000,
    totalHydrogenMol: values.Total_H_mol, totalOxygenMol: values.Total_O_mol,
    ...(values.Pressure_Pa !== undefined ? { pressurePa: values.Pressure_Pa, solventMoles: values.Water_mol } : {}) };
}

export function readPhreeqcSpecies(output) {
  const row = output.rows.at(-1), species = []; let column = 1;
  for (let i = 0; i < row[0]; i++) {
    const [id, amountMol, molalityMolPerKgWater, activity, charge, count] = row.slice(column, column + 6);
    column += 6; const elements = {};
    for (let j = 0; j < count; j++) { const element = row[column++], atoms = row[column++]; if (element !== 'charge') elements[element] = atoms; }
    species.push({ id, amountMol, molalityMolPerKgWater, activity, charge, elements,
      gamma: molalityMolPerKgWater > 0 ? activity / molalityMolPerKgWater : null });
  }
  return species;
}

export function checkPhreeqcRun(request, database, report) {
  const checks = [];
  const add = (name, actual, expected, bound) => checks.push({ name, actual, expected, bound,
    pass: Number.isFinite(actual) && Math.abs(actual - expected) <= bound });
  const positive = (name, value) => checks.push({ name, actual: value, pass: Number.isFinite(value) && value > 0 });
  const output = report.solved.outputs.find(item => item.number === 1);
  if (!output?.rows.length) return { status: 'FAIL', checks: [{ name: 'Selected output', pass: false }] };
  const state = readPhreeqcState(output), initial = readPhreeqcState(output, output.rows[0]);
  positive('Water mass', state.waterKg); positive('Density', state.densityKgPerM3); positive('Solution volume', state.volumeM3);
  positive('Water activity', state.waterActivity);
  add('Temperature', state.temperatureK, request.solution.temperatureK, 1e-10);
  if (state.pressurePa !== undefined) add('Pressure', state.pressurePa, request.solution.pressurePa, 1e-10 * request.solution.pressurePa);
  const phases = request.phases ?? [];
  const elements = new Set(['H', 'O', ...Object.keys(request.solution.totalsMolPerKgWater).map(element => element.split('(')[0])]);
  for (const phase of phases) {
    const counts = database.phases[phase.name].parsedFormula.elements;
    if (!counts) { checks.push({ name: `${phase.name} formula`, pass: false }); continue; }
    for (const element of Object.keys(counts)) elements.add(element);
    const amount = state.values[phase.name], saturationIndex = state.values['si_' + phase.name];
    checks.push({ name: `${phase.name} amount`, actual: amount, pass: Number.isFinite(amount) && amount >= 0 });
    checks.push({ name: `${phase.name} phase equilibrium`, actual: saturationIndex, expected: phase.targetSaturationIndex,
      pass: Number.isFinite(saturationIndex) && (amount > 1e-12 ? Math.abs(saturationIndex - phase.targetSaturationIndex) <= 1e-9
        : saturationIndex <= phase.targetSaturationIndex + 1e-9) });
  }
  const dissolved = (point, element) => element === 'H' ? point.totalHydrogenMol : element === 'O' ? point.totalOxygenMol : point.totalsMol[element];
  for (const element of elements) {
    const inputMol = Object.entries(request.solution.totalsMolPerKgWater).filter(([id]) => id.split('(')[0] === element)
      .reduce((sum, [, amount]) => sum + amount * request.solution.waterKg, 0);
    const feed = ['H', 'O'].includes(element) ? dissolved(initial, element) : inputMol;
    const solid = field => phases.reduce((sum, phase) => sum +
      field(phase) * (database.phases[phase.name].parsedFormula.elements?.[element] ?? 0), 0);
    const totalIn = feed + solid(phase => phase.amountMol), totalOut = dissolved(state, element) + solid(phase => state.values[phase.name]);
    add(`${element} total moles`, totalOut, totalIn, 1e-9 * Math.max(1, Math.abs(totalIn)));
  }
  if (request.solution.chargeBalance === 'pH') add('Solution charge', state.values['charge(eq)'], 0, 1e-9);
  const atomicMass = [...elements].reduce((sum, element) => sum + dissolved(state, element) * database.masters[element]?.weight / 1000, 0);
  add('Density and volume mass identity', state.densityKgPerM3 * state.volumeM3, atomicMass, 1e-9 * Math.max(1, Math.abs(atomicMass)));
  const speciesOutput = report.solved.outputs.find(item => item.number === 2);
  if (speciesOutput) {
    const species = readPhreeqcSpecies(speciesOutput);
    const ionicStrength = species.reduce((sum, item) => sum + .5 * item.molalityMolPerKgWater * item.charge ** 2, 0);
    add('Species ionic strength', ionicStrength, state.ionicStrengthMolPerKgWater, 1e-9 * Math.max(1, ionicStrength));
    for (const element of elements) {
      const nativeWater = element === 'H' ? 2 * state.solventMoles : element === 'O' ? state.solventMoles : 0;
      const total = nativeWater + species.reduce((sum, item) => sum + item.amountMol * (item.elements[element] ?? 0), 0);
      add(`${element} aqueous species moles`, total, dissolved(state, element), 1e-9 * Math.max(1, Math.abs(total)));
    }
    for (const item of species) add(`${item.id} molality identity`, item.amountMol,
      item.molalityMolPerKgWater * state.waterKg, 1e-9 * Math.max(1, Math.abs(item.amountMol)));
  }
  if (report.reopened) checks.push({ name: 'Stored native state', pass: report.solved.dump === report.reopened.dump });
  if (report.repeated) checks.push({ name: 'Repeated project calculation', pass: JSON.stringify(report.solved.outputs) === JSON.stringify(report.repeated.outputs) });
  return { status: checks.every(check => check.pass) ? 'PASS' : 'FAIL', checks, state,
    scope: 'Isothermal aqueous speciation and requested equilibrium phases. Process enthalpy and heat capacity are unavailable. Experimental accuracy is not assessed.' };
}
