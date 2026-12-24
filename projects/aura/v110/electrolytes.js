import { calculateDavies, calculateNaclCorrelation, ELECTROLYTE_SALTS } from './electrolyte-model.js';
import { mountAqueousEditor } from './workbench-aqueous.js';

export function setupElectrolytes(request) {
  const dialog = document.querySelector('#electrolytes-dialog'), form = dialog.querySelector('form');
  const model = form.elements.model, salt = form.elements.salt, molality = form.elements.molality;
  if (globalThis.auraBrowserCapabilities) model.querySelector('[value="liquac2"]').disabled = true;
  const result = dialog.querySelector('[data-result]');
  for (const [id, item] of Object.entries(ELECTROLYTE_SALTS)) salt.add(new Option(`${item.label} · ${item.formula}`, id));
  document.querySelector('#open-electrolytes').addEventListener('click', () => dialog.showModal());
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  model.addEventListener('change', () => {
    for (const option of salt.options) option.disabled = model.value !== 'davies' && option.value !== 'nacl';
    if (model.value !== 'davies') salt.value = 'nacl';
    result.replaceChildren();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault(); const button = form.querySelector('button'); button.disabled = true; result.textContent = 'Calculating…';
    try {
      const value = model.value === 'davies' ? calculateDavies(salt.value, +molality.value)
        : model.value === 'nacl-correlation' ? calculateNaclCorrelation(+molality.value)
        : await request('/api/tools/electrolytes', { model: model.value, salt: salt.value, saltMolalityMolPerKgWater: +molality.value });
      result.replaceChildren();
      const summary = document.createElement('p'); summary.textContent = `I = ${value.ionicStrengthMolPerKgWater.toPrecision(5)} mol/kg water · Mean γ = ${value.meanIonicActivityCoefficient.toPrecision(5)}`; result.append(summary);
      const table = document.createElement('table'), head = table.createTHead().insertRow();
      for (const label of ['Ion', 'Charge', 'Molality', 'γ', 'Activity']) { const cell = document.createElement('th'); cell.textContent = label; head.append(cell); }
      const body = table.createTBody();
      for (const ion of value.species.filter(ion => ion.charge !== 0)) {
        const row = body.insertRow();
        for (const text of [ion.name, ion.charge, ion.molalityMolPerKgWater.toPrecision(5), ion.gamma.toPrecision(5), ion.activity.toPrecision(5)]) row.insertCell().textContent = text;
      }
      if (value.species.length) result.append(table);
      else { const activity = document.createElement('p'); activity.textContent = `Mean ionic activity = ${value.meanIonicActivity.toPrecision(5)}`; result.append(activity); }
      if (value.reference) {
        const benchmark = document.createElement('p'), source = document.createElement('a'); source.href = value.reference.source; source.target = '_blank'; source.rel = 'noopener'; source.textContent = value.reference.table;
        benchmark.append(`Reference mean γ = ${value.reference.meanGamma}; deviation = ${value.reference.relativeErrorPercent.toFixed(2)}%. `, source); result.append(benchmark);
      }
      const scope = document.createElement('p'); scope.textContent = value.scope; result.append(scope);
    } catch (error) { result.textContent = error.message; }
    finally { button.disabled = false; }
  });
  const generic = document.createElement('details'), heading = document.createElement('summary');
  heading.textContent = 'Generic aqueous equilibrium'; generic.append(heading); dialog.append(generic);
  const nativeDatabases = globalThis.auraBrowserCapabilities?.aqueous?.databases ?? [];
  if (!nativeDatabases.length) return mountAqueousEditor(generic);
  const correlations = document.createElement('details'), title = document.createElement('summary');
  title.textContent = 'Activity correlations'; correlations.append(title);
  for (const child of [...dialog.children]) if (child.tagName !== 'HEADER' && child !== generic) correlations.append(child);
  dialog.append(correlations); generic.open = true; heading.textContent = 'Aqueous equilibrium';
  dialog.querySelector('h2').textContent = 'Aqueous equilibrium';
  const saved = JSON.parse(localStorage.getItem('aura-aqueous-project') ?? 'null');
  const initial = saved?.request ?? { database: nativeDatabases[0].name, solution: { temperatureK: 298.15, pressurePa: 101325,
    pH: 7, chargeBalance: 'pH', waterKg: 1, totalsMolPerKgWater: {} }, phases: [] };
  let currentRequest = initial;
  return mountAqueousEditor(generic, { request: initial, initialResult: saved?.result, nativeDatabases,
    naclContinuousFlow: globalThis.auraBrowserCapabilities?.aqueous?.naclContinuousFlow === true,
    mixedSaltMaterialFlow: globalThis.auraBrowserCapabilities?.aqueous?.mixedSaltMaterialFlow === true,
    onRequestChange(request, result = null) { currentRequest = request; localStorage.setItem('aura-aqueous-project', JSON.stringify({ request, result })); },
    onResult(result) { localStorage.setItem('aura-aqueous-project', JSON.stringify({ request: currentRequest, result })); } });
}
