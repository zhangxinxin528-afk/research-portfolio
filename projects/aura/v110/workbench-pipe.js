const fields = [
  ['densityKgPerM3', 'Liquid density / kg/m³', 'fluid'],
  ['dynamicViscosityPaS', 'Dynamic viscosity / Pa·s', 'fluid'],
  ['massFlowKgPerS', 'Mass flow / kg/s'], ['diameterM', 'Internal diameter / m'],
  ['lengthM', 'Length / m'], ['roughnessM', 'Absolute roughness / m'],
  ['minorLossCoefficient', 'Local loss coefficient'], ['elevationChangeM', 'Elevation change / m'],
];
const initial = { fluid: { phase: 'liquid', densityKgPerM3: null, dynamicViscosityPaS: null, source: '' },
  massFlowKgPerS: 1, diameterM: .1, lengthM: 10, roughnessM: 0, minorLossCoefficient: 0, elevationChangeM: 0 };
const key = 'aura-pipe-rating';
const element = (tag, text) => { const item = document.createElement(tag); if (text !== undefined) item.textContent = text; return item; };

/** Independent constant-property rating; does not modify flowsheet specifications. */
export function mountPipeRating(parent, { storage = localStorage,
  createWorker = () => new Worker(new URL('./browser-pipe-worker.js', import.meta.url), { type: 'module' }) } = {}) {
  const saved = storage.getItem(key), request = saved ? JSON.parse(saved) : structuredClone(initial);
  const form = element('form'), inputs = new Map(), status = element('p'), results = element('div');
  status.className = 'inspector-notice';
  form.append(element('p', 'Supply a constant-density liquid state and its source. This rating is separate from the flowsheet.'));
  for (const [name, title, scope] of [...fields, ['source', 'Fluid property source', 'fluid']]) {
    const label = element('label'), input = element('input'); label.className = 'field';
    label.append(element('span', title), input); input.name = name; input.required = true;
    input.type = name === 'source' ? 'text' : 'number'; input.setAttribute('aria-label', title);
    if (input.type === 'number') { input.step = 'any'; if (name !== 'elevationChangeM') input.min = '0'; }
    input.value = (scope ? request[scope][name] : request[name]) ?? '';
    inputs.set(name, input); form.append(label);
  }
  const actions = element('div'), runButton = element('button', 'Run'), importButton = element('button', 'Import'), exportButton = element('button', 'Export');
  actions.className = 'form-actions'; runButton.className = 'primary'; runButton.type = 'submit';
  importButton.type = exportButton.type = 'button'; actions.append(runButton, importButton, exportButton);
  form.append(actions, status, results); parent.append(form);
  let worker, running = false, result = null;
  function read() {
    const model = { fluid: { phase: 'liquid', source: inputs.get('source').value.trim() } };
    for (const [name, , scope] of fields) (scope ? model[scope] : model)[name] = inputs.get(name).value === '' ? null : Number(inputs.get(name).value);
    return model;
  }
  function changed() { result = null; results.replaceChildren(); status.textContent = 'Inputs changed. Run to recompute.'; storage.setItem(key, JSON.stringify(read())); }
  function setRequest(value) {
    if (value.fluid.phase !== 'liquid') throw new Error('Pipe rating requires a single liquid phase.');
    for (const [name, , scope] of [...fields, ['source', '', 'fluid']]) inputs.get(name).value = (scope ? value[scope][name] : value[name]) ?? '';
    changed();
  }
  async function run() {
    if (running) return;
    running = true; result = null; results.replaceChildren(); status.textContent = 'Running…';
    for (const item of [...inputs.values(), runButton, importButton, exportButton]) item.disabled = true;
    try {
      worker ??= createWorker();
      const response = await new Promise(resolve => {
        worker.onmessage = ({ data }) => resolve(data);
        worker.onerror = ({ message }) => {
          worker.terminate(); worker = null; resolve({ ok: false, error: message });
        };
        worker.postMessage(read());
      });
      if (!response.ok) throw new Error(response.error);
      result = response.result; status.textContent = 'Rated locally'; storage.setItem(key, JSON.stringify(read()));
      const list = element('dl');
      for (const [title, name] of [['Velocity / m/s', 'velocityMPerS'], ['Reynolds number', 'reynolds'],
        ['Darcy friction factor', 'darcyFrictionFactor'], ['Wall pressure loss / Pa', 'wallPressureLossPa'],
        ['Local pressure loss / Pa', 'minorPressureLossPa'], ['Elevation pressure change / Pa', 'elevationPressureChangePa'],
        ['Inlet minus outlet pressure / Pa', 'pressureDropPa'], ['Dissipated hydraulic power / W', 'dissipatedHydraulicPowerW']]) {
        const value = element('dd', String(result[name])); value.setAttribute('translate', 'no'); value.dataset.result = name;
        list.append(element('dt', title), value);
      }
      results.append(list, element('p', 'Pressure loss is not a heat duty. Gas, two-phase flow and thermal coupling are not included.'));
      const sources = element('details'); sources.append(element('summary', 'Sources'));
      const fluid = element('p', result.fluidSource); fluid.setAttribute('translate', 'no'); sources.append(fluid);
      for (const url of result.sources) { const link = element('a', url); link.href = url; link.target = '_blank'; link.rel = 'noopener'; link.setAttribute('translate', 'no'); sources.append(link); }
      results.append(sources); return result;
    } catch (error) { status.textContent = error.message; throw error; }
    finally { running = false; for (const item of [...inputs.values(), runButton, importButton, exportButton]) item.disabled = false; }
  }
  form.addEventListener('input', changed);
  form.addEventListener('submit', event => { event.preventDefault(); run().catch(() => {}); });
  exportButton.addEventListener('click', () => {
    const link = element('a'), url = URL.createObjectURL(new Blob([JSON.stringify(read(), null, 2)], { type: 'application/json' }));
    link.href = url; link.download = 'aura-pipe-rating.json'; link.click(); URL.revokeObjectURL(url);
  });
  importButton.addEventListener('click', () => {
    const input = element('input'); input.type = 'file'; input.accept = '.json';
    input.addEventListener('change', async () => { if (!input.files[0]) return;
      try { setRequest(JSON.parse(await input.files[0].text())); } catch (error) { status.textContent = error.message; } }); input.click();
  });
  return { read, run, setRequest, result: () => result, destroy() { worker?.terminate(); form.remove(); } };
}
