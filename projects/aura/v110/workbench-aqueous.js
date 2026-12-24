import { createDefaultAqueousRequest } from './shared/aqueous/demo.js';
import { createAqueousDocument, parseAqueousDocument } from './shared/aqueous/document.js';
import { renderNaclFlowDiagram } from './workbench-nacl-flow.js';
import { streamTotals } from './shared/aqueous/streams.js';

const node = (tag, text) => { const item = document.createElement(tag); if (text !== undefined) item.textContent = text; return item; };
const number = value => typeof value === 'number' ? value.toPrecision(6) : value ?? '—';
const table = (labels, rows) => {
  const item = node('table'), head = item.createTHead().insertRow(), body = item.createTBody();
  for (const label of labels) head.append(node('th', label));
  for (const values of rows) { const row = body.insertRow(); for (const value of values) row.insertCell().textContent = number(value); }
  return item;
};

export function mountAqueousEditor(parent, {
  request = createDefaultAqueousRequest(), onRequestChange = () => {}, onResult = () => {},
  nativeDatabases = [], initialResult = null, naclContinuousFlow = false, mixedSaltMaterialFlow = false,
  createWorker = () => new Worker(new URL('./browser-aqueous-worker.js', import.meta.url), { type: 'module' }),
} = {}) {
  const root = node('section'), modelDetails = node('details'), input = node('textarea');
  root.className = 'aqueous-editor';
  root.append(node('p', 'Define the calculation in Model JSON.'));
  const database = node('select'); database.setAttribute('aria-label', 'Aqueous database');
  for (const item of [{ name: '', label: 'Custom reactions' }, ...nativeDatabases,
    { name: 'water-evaporator', label: 'Water evaporator · IF97' },
    { name: 'inert-wet-solid-dryer', label: 'Wet solid thermal dryer · IF97' },
    { name: 'nacl-vacuum-boiling', label: 'NaCl vacuum evaporator' },
    { name: 'nacl-crystallizer', label: 'NaCl cooling crystallizer' },
    { name: 'nacl-membrane-evaporator', label: 'NaCl membrane evaporator' },
    { name: 'nacl-wet-salt-dryer', label: 'Wet NaCl crystal dryer' },
    ...(naclContinuousFlow ? [{ name: 'nacl-flow-project', label: 'NaCl connected flowsheet' }] : []),
    ...(mixedSaltMaterialFlow ? [{ name: 'mixed-salt-flow-project', label: 'Mixed salts · material flow' }] : [])]) {
    const option = node('option', item.label); option.value = item.name; database.append(option);
  }
  if (nativeDatabases.length) { const label = node('label', 'Aqueous database'); label.append(database); root.append(label); }
  input.rows = 14; input.spellcheck = false; input.wrap = 'off'; input.setAttribute('aria-label', 'Aqueous model JSON');
  Object.assign(input.style, { width: '100%', boxSizing: 'border-box', resize: 'vertical', fontFamily: 'monospace' });
  modelDetails.append(node('summary', 'Model JSON'), input);
  const controls = node('div'), runButton = node('button', 'Run'), importButton = node('button', 'Import'), exportButton = node('button', 'Export');
  for (const button of [runButton, importButton, exportButton]) button.type = 'button';
  Object.assign(controls.style, { display: 'flex', gap: '8px', margin: '12px 0' });
  controls.append(runButton, importButton, exportButton);
  const fileInput = node('input'); fileInput.type = 'file'; fileInput.accept = '.json,application/json'; fileInput.hidden = true;
  const status = node('p'), results = node('div'); status.setAttribute('role', 'status');
  root.append(modelDetails, controls, fileInput, status, results); parent.append(root);
  let worker, sequence = 0, result = null;
  const read = () => JSON.parse(input.value);

  function render(value, model) {
    results.replaceChildren();
    if (model.kind === 'mixed-salt-flow-project') {
      const streams = Object.values(value.streams), totals = streams.map(s => streamTotals(s.chemistry, s.phaseStream));
      results.append(node('p', 'Qualification point: 298.15 K · 101325 Pa. Wider temperature, pressure and experimental accuracy are unqualified.'),
        node('p', 'Energy: UNAVAILABLE'),
        table(['Stream', 'Temperature / K', 'Pressure / Pa', 'Free water / kg/s', 'Mass flow / kg/s', 'Charge flow / mol/s', 'Enthalpy flow / W'],
          streams.map((s, i) => [s.id, s.temperatureK, s.pressurePa, s.phaseStream.solvent.massFlowKgPerS,
            totals[i].massFlowKgPerS, totals[i].chargeMolarFlowMolPerS, s.phaseStream.properties.enthalpyFlowW.status])));
      const phases = node('details'); phases.append(node('summary', 'Species and solid phases'),
        table(['Stream', 'Phase', 'Species', 'Species flow / mol/s'], streams.flatMap(s =>
          Object.entries(s.phaseStream.phases).flatMap(([phase, row]) => Object.entries(row.molarFlowMolPerS).map(([id, rate]) => [s.id, phase, id, rate])))),
        table(['Stream', 'Solid', 'Hydrate water / mol/s'], streams.flatMap(s => Object.entries(s.hydrationWaterMolPerS).map(([id, rate]) => [s.id, id, rate]))));
      const elements = node('details'); elements.append(node('summary', 'Element ledger'),
        table(['Stream', 'Element', 'Element flow / mol/s'], streams.flatMap((s, i) => Object.entries(totals[i].elementMolarFlowMolPerS).map(([id, rate]) => [s.id, id, rate]))));
      const equipment = node('details'); equipment.append(node('summary', 'Equipment'),
        table(['Unit', 'Type', 'Inlet streams', 'Outlet ports', 'Energy'], Object.values(value.units).map(u =>
          [u.id, u.type, u.inputStreams.join(', '), Object.keys(u.outputs).join(', '), u.energy.status])));
      const checks = node('details'); checks.append(node('summary', 'Physical checks'),
        table(['Unit', 'Check', 'Actual', 'Expected', 'Tolerance', 'Status'],
          [...value.checks.map(c => ['Flowsheet', c]), ...Object.values(value.units).flatMap(u => u.checks.map(c => [u.id, c])),
            ...streams.flatMap(s => s.checks.map(c => [s.id, c]))]
            .map(([id, c]) => [id, c.name, c.actual ?? c.amountMol, c.expected ?? c.saturationIndex, c.bound, c.pass ? 'PASS' : 'FAIL'])));
      const native = node('details'); native.append(node('summary', 'Native checks and parameter coverage'),
        node('pre', JSON.stringify(streams.map(s => ({ id: s.id, checks: s.checks, parameterCoverage: s.parameterCoverage })), null, 2)));
      results.append(phases, elements, equipment, checks, native);
    }
    if (model.kind === 'nacl-flow-project') {
      const diagram = node('details'); diagram.append(node('summary', 'Flowsheet'), renderNaclFlowDiagram(model));
      diagram.style.overflow = 'auto'; results.append(diagram);
      results.append(table(['Stream', 'Temperature / K', 'Pressure / Pa', 'Liquid water / kg/s',
        'Dissolved NaCl / mol/s', 'Halite / mol/s', 'Water vapor / kg/s', 'Enthalpy flow / W'],
      Object.values(value.streams).map(s => [s.id, s.temperatureK, s.pressurePa, s.liquidWaterKgPerS,
        s.dissolvedNaClMolPerS, s.solidHaliteMolPerS, s.vaporWaterKgPerS, s.enthalpyFlowW])));
      const equipment = node('details'); equipment.append(node('summary', 'Equipment'),
        table(['Unit', 'Type', 'Heat duty / W'], Object.values(value.units).map(u => [u.id, u.type, u.heatDutyW])));
      const checks = node('details'); checks.append(node('summary', 'Physical checks'),
        table(['Unit', 'Check', 'Residual', 'Tolerance', 'Status'],
          [...value.checks.map(c => ['Flowsheet', c]), ...Object.values(value.units).flatMap(u => u.checks.map(c => [u.id, c]))]
            .map(([id, c]) => [id, c.name, c.residual, c.bound, c.pass ? 'PASS' : 'FAIL'])));
      results.append(equipment, checks, node('p', `Enthalpy reference: ${value.referenceId}`));
    }
    const equilibrium = value.equilibrium?.equilibrium ?? value.equilibrium ?? value;
    if (value.model === 'NaCl-Archer1992-IF97' || value.kind === 'nacl-vacuum-boiling') {
      results.append(table(['Property', 'Value'], [['Temperature / K', value.temperatureK],
        ['Liquid pressure / Pa', value.pressurePa], ['Vapor pressure / Pa', value.vapor?.pressurePa],
        ['Liquid water / kg', value.product.waterKg ?? value.product.liquidWaterKg], ['Water vapor / kg', value.vapor?.massKg ?? 0],
        ['Dissolved NaCl / mol', value.product.saltMol ?? value.product.dissolvedSaltMol], ['Halite crystals / mol', value.product.solidSaltMol],
        ['Net crystal formation / mol', value.netCrystalMol], ['Heat duty / J', value.dutyJ],
        ['Heat duty / W', value.heatDutyW]]),
        table(['Check', 'Residual', 'Tolerance', 'Status'], value.checks.map(c => [c.name, c.residual, c.bound, c.pass ? 'PASS' : 'FAIL'])));
    }
    if (value.kind === 'water-evaporator' || value.kind === 'inert-wet-solid-dryer') {
      results.append(table(['Property', 'Value'], [['Temperature / K', value.temperatureK], ['Absolute pressure / Pa', value.pressurePa],
        ['Liquid water / kg', value.product.liquidWaterKg], ['Water vapor / kg', value.vapor.massKg],
        ['Heat duty / J', value.dutyJ], ['Heat duty / W', value.heatDutyW], ['Latent heat / J/kg', value.latentHeatJPerKg]]),
        table(['Check', 'Residual', 'Tolerance', 'Status'], value.checks.map(c => [c.name, c.residual, c.bound, c.pass ? 'PASS' : 'FAIL'])));
      if (value.product.solids.length) results.append(table(['Inert solid', 'Mass / kg'], value.product.solids.map(s => [s.id, s.massKg])));
    }
    if (value.kind === 'phreeqc-process') {
      results.append(table(['Property', 'Value'], [['Temperature / K', value.outlet.temperatureK], ['Absolute pressure / Pa', value.outlet.pressurePa],
        ['Water / kg', value.outlet.waterKg], ['Water removed / mol', value.vapor.amountMol],
        ['Heat duty / J', value.energy.dutyJ ?? 'UNAVAILABLE'], ['Heat duty / W', value.energy.heatDutyW ?? 'UNAVAILABLE']]),
        table(['Solid', 'Amount / mol', 'Saturation index'], value.outlet.phases.map(p => [p.name, p.amountMol, p.saturationIndex])),
        table(['Check', 'Actual', 'Expected', 'Tolerance', 'Status'], value.checks.map(c => [c.name, c.actual, c.expected, c.bound, c.pass ? 'PASS' : 'FAIL'])));
      if (value.energy.reason) results.append(node('p', value.energy.reason));
    }
    if (value.kind === 'phreeqc-equilibrium') {
      results.append(table(['Property', 'Value'], [['pH', value.pH],
        ['Ionic strength / mol/kg water', value.ionicStrengthMolPerKgWater], ['Water mass / kg', value.waterKg],
        ['Density / kg/m³', value.densityKgPerM3], ['Water activity', value.waterActivity], ['Solution volume / m³', value.volumeM3]]));
      results.append(table(['Element', 'Dissolved amount / mol'], Object.entries(value.totalsMol)));
      if (value.phases.length) results.append(table(['Solid', 'Formula', 'Amount / mol', 'Saturation index'],
        value.phases.map(phase => [phase.name, phase.formula, phase.amountMol, phase.saturationIndex])));
      if (value.species?.length) {
        const species = node('details'); species.append(node('summary', 'Aqueous species'),
          table(['Species', 'Charge', 'Amount / mol', 'Molality / mol/kg water', 'γ', 'Activity'],
            value.species.map(item => [item.id, item.charge, item.amountMol, item.molalityMolPerKgWater, item.gamma, item.activity])));
        results.append(species);
      }
      const checked = node('details'); checked.append(node('summary', 'Physical checks'),
        table(['Check', 'Actual', 'Expected', 'Tolerance', 'Status'],
          [...value.checks, ...(value.train?.checks ?? [])].map(check => [check.name, check.actual, check.expected, check.bound, check.pass ? 'PASS' : 'FAIL'])));
      results.append(checked);
      if (value.train) {
        const streams = [['Inlet', value.train.slurry], ...(value.train.filter ? [['Cake', value.train.filter.cake], ['Filtrate', value.train.filter.filtrate]] : []),
          ...(value.train.dryer ? [['Dried product', value.train.dryer.product], ['Vapor', { vaporKgPerH: value.train.dryer.vaporKgPerH }]] : [])];
        results.append(table(['Stream', 'Phase', 'Species', 'Mass flow / kg/h'], streams.flatMap(([name, stream]) =>
          [['Liquid', stream.liquidKgPerH ?? {}], ['Solid', stream.suspendedSolidKgPerH ?? {}], ['Vapor', stream.vaporKgPerH ?? {}]].flatMap(([phase, values]) => Object.entries(values).map(([id, amount]) => [name, phase, id, amount])))));
        results.append(node('p', value.train.scope));
        if (value.train.filter) results.append(node('p', value.train.filter.scope));
        if (value.train.dryer) results.append(node('p', value.train.dryer.scope));
      }
      if (value.native.solved.warnings) results.append(node('p', value.native.solved.warnings));
    }
    if (equilibrium.distribution) {
      results.append(node('p', `pH: ${number(equilibrium.pH)} · Ionic strength: ${number(equilibrium.ionicStrengthMolPerKgWater)} mol/kg water`));
      results.append(table(['Species', 'Molality / mol/kg water', 'γ', 'Activity'], equilibrium.distribution.map(s => [s.id, s.molalityMolPerKgWater, s.gamma, s.activity])));
      if (equilibrium.solids.length) results.append(table(['Solid', 'Amount / mol/kg water', 'Saturation index'], equilibrium.solids.map(s => [s.id, s.amountMolPerKgWater, s.saturationIndex])));
      const checked = value.equilibrium?.checks ?? value.checks;
      const checks = [
        ['Equilibrium maximum residual', equilibrium.maxResidual],
        ['Solution charge / mol/kg water', equilibrium.chargeMolPerKgWater],
        ...(checked ? [
          ['Water residual / kg/s', checked.waterResidualKgPerS],
          ['Mass residual / kg/s', checked.massResidualKgPerS],
          ['Charge residual / mol/s', checked.chargeResidualMolPerS],
          ...Object.entries(checked.elementResidualMolPerS).map(([id, residual]) => [`${id} residual / mol/s`, residual]),
        ] : []),
        ...(value.filter ? [['Filter water residual / kg/s', value.checks.waterFilterResidualKgPerS],
          ['Train mass residual / kg/s', value.checks.massResidualKgPerS], ['Train charge residual / mol/s', value.checks.chargeResidualMolPerS]] : []),
      ];
      results.append(table(['Check', 'Residual'], checks));
      results.append(node('p', 'Enthalpy: UNAVAILABLE · Density: UNAVAILABLE. This is an isothermal material calculation; native thermal flowsheet integration is unavailable.'));
    }
    if (value.scope) results.append(node('p', value.scope));
    if (equilibrium !== value && equilibrium.scope) results.append(node('p', equilibrium.scope));
    const sources = node('details'); sources.append(node('summary', 'Sources and scope'));
    const chemistry = model.chemistry ?? (typeof model.model === 'object' ? model.model : null);
    const sourceText = chemistry ? {
      activityModel: chemistry.activityModel, waterActivity: 1, neutralSpeciesGamma: 1,
      temperatureK: equilibrium.temperatureK, pressurePa: equilibrium.pressurePa,
      reactions: chemistry.reactions.map(r => ({ id: r.id, log10K: r.log10K,
        referenceTemperatureK: r.referenceTemperatureK, temperatureRangeK: r.temperatureRangeK ?? 'UNSPECIFIED', source: r.source })),
      molarMasses: chemistry.species.filter(s => s.molarMassKgPerMol !== undefined)
        .map(s => ({ id: s.id, molarMassKgPerMol: s.molarMassKgPerMol, source: s.molarMassSource })),
    } : value.sources || value.source ? { source: value.sources ?? value.source, parameterCoverage: value.parameterCoverage } : model.specification;
    sources.append(node('pre', JSON.stringify(sourceText, null, 2)));
    const raw = node('details'); raw.append(node('summary', 'Result JSON'), node('pre', JSON.stringify(value, null, 2)));
    results.append(sources, raw);
  }

  function setRequest(next, restoredResult = null) {
    input.value = JSON.stringify(next, null, 2); result = restoredResult;
    database.value = next.kind === 'mixed-salt-flow-project' ? next.kind : next.database ?? next.kind ?? '';
    results.replaceChildren(); status.textContent = restoredResult ? 'Imported result. Run to recompute.' : 'Ready';
    if (restoredResult) render(restoredResult, next);
    onRequestChange(structuredClone(next), restoredResult);
  }

  async function run() {
    for (const control of [runButton, input, importButton, exportButton, database]) control.disabled = true;
    status.textContent = 'Calculating locally…'; result = null; results.replaceChildren();
    try {
      const request = read();
      if (request.kind === 'nacl-flow-project' && !naclContinuousFlow)
        throw new Error('Connected NaCl flows are pending validation with this browser build.');
      if (request.kind === 'mixed-salt-flow-project' && !mixedSaltMaterialFlow)
        throw new Error('Connected mixed-salt flows are pending validation with this browser build.');
      onRequestChange(structuredClone(request)); worker ??= createWorker();
      const reply = await new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => data.ok ? resolve(data) : reject(Object.assign(new Error(data.error), { trials: data.trials, result: data.result }));
        worker.onerror = event => reject(new Error(event.message));
        worker.postMessage({ id: ++sequence, request, ...(request.kind === 'mixed-salt-flow-project' ? { mixedSaltMaterialFlow } : {}) });
      });
      result = reply.result; render(result, request);
      const equilibrium = result.equilibrium ?? result;
      status.textContent = `${equilibrium.status ?? 'Completed'} · Computed in your browser`;
      onResult(result, reply); return reply;
    } catch (error) {
      status.textContent = error.message;
      if (error.result) render(error.result, read());
      if (error.trials) results.append(node('pre', JSON.stringify(error.trials, null, 2)));
      throw error;
    }
    finally { for (const control of [runButton, input, importButton, exportButton, database]) control.disabled = false; }
  }

  database.addEventListener('change', () => {
    if (database.value === 'mixed-salt-flow-project') {
      setRequest({ kind: 'mixed-salt-flow-project', model: 'PHREEQC-Pitzer-continuous-isothermal-v1', database: 'pitzer.dat',
        units: [
          { id: 'F-Ca', type: 'feed', spec: { temperatureK: 298.15, pressurePa: 101325, waterKgPerS: .5, pH: 7, elementMolPerS: { Ca: .1, Cl: .2 } } },
          { id: 'F-SO4', type: 'feed', spec: { temperatureK: 298.15, pressurePa: 101325, waterKgPerS: .5, pH: 7, elementMolPerS: { Na: .2, 'S(6)': .1, K: .03, Cl: .03 } } },
          { id: 'M', type: 'mixer', spec: {} }, { id: 'CR', type: 'equilibrium', spec: { phases: ['Gypsum', 'Anhydrite'] } },
          { id: 'FL', type: 'filter', spec: { solidCaptureFraction: .98, liquidToCakeFraction: .1 } },
          { id: 'Cake', type: 'product', spec: {} }, { id: 'Filtrate', type: 'product', spec: {} } ],
        streams: [['F-Ca', 'out', 'M', 'in1'], ['F-SO4', 'out', 'M', 'in2'], ['M', 'out', 'CR', 'in'],
          ['CR', 'out', 'FL', 'in'], ['FL', 'cake', 'Cake', 'in'], ['FL', 'filtrate', 'Filtrate', 'in']]
          .map(([sourceId, sourcePort, targetId, targetPort], i) => ({ id: 'S-' + (i + 1),
            source: { unitId: sourceId, port: sourcePort }, target: { unitId: targetId, port: targetPort } })) });
      return;
    }
    if (database.value === 'nacl-flow-project') {
      setRequest({ kind: 'nacl-flow-project', model: 'NaCl-Archer1992-IF97-pressure-v2', units: [
        { id: 'F-101', type: 'feed', spec: { temperatureK: 350, pressurePa: 100000, waterKgPerS: 1, totalNaClMolPerS: 7 } },
        { id: 'CR-101', type: 'crystallizer', spec: { outletTemperatureK: 310 } }, { id: 'P-101', type: 'product', spec: {} } ],
      streams: [{ id: 'S-101', source: { unitId: 'F-101', port: 'out' }, target: { unitId: 'CR-101', port: 'in' } },
        { id: 'S-102', source: { unitId: 'CR-101', port: 'out' }, target: { unitId: 'P-101', port: 'in' } }] });
      return;
    }
    if (database.value === 'nacl-vacuum-boiling') {
      setRequest({kind:database.value,model:'NaCl-Archer1992-IF97-pressure-v2',pressurePa:30000,
        inlet:{temperatureK:298.15,pressurePa:100000,waterKg:1,totalSaltMol:5},waterRemovalKg:.5,basisTimeS:3600});
      return;
    }
    if (database.value.startsWith('nacl-')) {
      setRequest({ kind: database.value, model: 'NaCl-Archer1992-IF97',
        inlet: { temperatureK: 370, waterKg: 1, totalSaltMol: 8 }, temperatureK: 323.15,
        waterRemovalKg: database.value === 'nacl-crystallizer' ? 0 : database.value === 'nacl-wet-salt-dryer' ? 1 : 0.5,
        nonvolatileSalt: true, noBoundWater: true, basisTimeS: 3600 });
      return;
    }
    if (database.value === 'water-evaporator' || database.value === 'inert-wet-solid-dryer') {
      setRequest({ kind: database.value, inlet: { waterKg: 1, temperatureK: 298.15, pressurePa: 101325,
        ...(database.value === 'inert-wet-solid-dryer' ? { solids: [{ id: 'Inert example', massKg: 1,
          inert: true, insoluble: true, nonadsorbing: true, nonvolatile: true, heatCapacityJPerKgK: 800,
          densityKgPerM3: 2500, temperatureRangeK: [273.15, 623.15], pressureRangePa: [1000, 1e7],
          source: 'Illustrative user-specified constant Cp and density; replace with material data.' }] } : {}) },
        pressurePa: 101325, waterRemovalKg: 0.5, basisTimeS: 3600 });
      return;
    }
    setRequest(database.value ? {
    database: database.value, solution: { temperatureK: 298.15, pressurePa: 101325, pH: 7,
      chargeBalance: 'pH', waterKg: 1, totalsMolPerKgWater: {} }, phases: [],
    } : createDefaultAqueousRequest());
  });
  input.addEventListener('input', () => { result = null; results.replaceChildren(); status.textContent = 'Model edited. Run to recompute.'; });
  runButton.addEventListener('click', () => run().catch(() => {}));
  importButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    try {
      const project = parseAqueousDocument(await fileInput.files[0].text());
      setRequest(project.request, project.result);
    } catch (error) { status.textContent = error.message; }
    fileInput.value = '';
  });
  function exportDocument() { return createAqueousDocument(read(), result); }
  exportButton.addEventListener('click', () => {
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(exportDocument(), null, 2)], { type: 'application/json' }));
      const link = node('a'); link.href = url; link.download = 'aura-aqueous.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { status.textContent = error.message; }
  });
  setRequest(request, initialResult);
  return { read, setRequest, run, exportDocument, importDocument(text) {
    const value = parseAqueousDocument(text); setRequest(value.request, value.result); return value;
  }, destroy() { worker?.terminate(); root.remove(); } };
}
