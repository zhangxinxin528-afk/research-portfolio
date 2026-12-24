import { convertFractions, massToMolarFlow, molarToMassFlow } from './workbench-composition.js';

const preferences = { composition: 'mass', flow: 'mass', units: { mass: 'kg/h', mole: 'kmol/h' } };
const flowUnits = { mass: { 'kg/s': 1, 'kg/h': 1 / 3600 }, mole: { 'mol/s': 1, 'kmol/h': 1 / 3.6 } };
const node = (tag, className, text) => { const element = document.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; };
const displayed = (value) => Number.isFinite(value) ? Number(value.toPrecision(12)) : '';

export function createFeedEditor(parent, spec, compounds, catalog) {
  const molecularWeights = Object.fromEntries(compounds.map((id) => [id, catalog.find((compound) => compound.id === id).molecularWeightKgPerKmol]));
  const validComposition = (fractions) => compounds.every((id) => Number.isFinite(fractions[id]) && fractions[id] >= 0 && fractions[id] <= 1)
    && Math.abs(compounds.reduce((sum, id) => sum + fractions[id], 0) - 1) <= 1e-10;
  // Canonical values change only in input handlers, never when changing display bases or units.
  let massFractions = structuredClone(spec.massFractions || {}), massFlow = spec.massFlowKgPerS;
  const initialCompositionValid = validComposition(massFractions);
  let compositionBasis = initialCompositionValid ? preferences.composition : 'mass';
  let flowBasis = initialCompositionValid ? preferences.flow : 'mass', flowUnit = preferences.units[flowBasis];
  let draftFractions = compositionBasis === 'mass' ? { ...massFractions } : convertFractions(massFractions, 'mass', 'mole', molecularWeights);
  let givenFlow = flowBasis === 'mass' || massFlow === undefined ? massFlow : massToMolarFlow(massFlow, massFractions, molecularWeights);

  const field = (label, input) => { const wrapper = node('label', 'field'); wrapper.append(node('span', '', label), input); parent.append(wrapper); return input; };
  const choice = (label, entries) => {
    const select = node('select'); select.setAttribute('aria-label', label);
    for (const [value, text] of entries) { const option = node('option', '', text); option.value = value; select.append(option); }
    return field(label, select);
  };
  parent.append(node('div', 'form-section', 'Feed flow'));
  const flowChoice = choice('Flow basis', [['mass', 'Mass flow'], ['mole', 'Molar flow']]); flowChoice.value = flowBasis;
  const flowLabel = node('label', 'field'), flowTitle = node('span'), flowGroup = node('div', 'quantity-input'), flowInput = node('input'), unitChoice = node('select');
  flowInput.name = 'massFlowKgPerS'; flowInput.type = 'number'; flowInput.step = 'any'; flowInput.min = '0'; flowInput.required = true;
  unitChoice.setAttribute('aria-label', 'Feed flow unit'); flowGroup.append(flowInput, unitChoice); flowLabel.append(flowTitle, flowGroup); parent.append(flowLabel);
  parent.append(node('div', 'form-section', 'Feed composition'));
  const compositionChoice = choice('Composition basis', [['mass', 'Mass fraction'], ['mole', 'Mole fraction']]); compositionChoice.value = compositionBasis;
  const fractionInputs = new Map();
  for (const id of compounds) {
    const compound = catalog.find((item) => item.id === id), input = node('input');
    input.type = 'number'; input.step = 'any'; input.min = '0'; input.max = '1'; input.required = true; input.name = `fraction_${id}`;
    field(`${compound.label} / ${compound.formula}`, input); fractionInputs.set(id, input);
  }
  const total = node('div', 'inspector-notice'), message = node('div', 'inspector-notice inspector-warning');
  total.setAttribute('role', 'status'); message.setAttribute('role', 'status'); message.hidden = true; parent.append(total, message);
  parent.append(node('p', 'inspector-subtitle', 'Flow and composition bases are independent. Switching bases preserves the physical inputs. Changing composition preserves the specified flow in its current basis.'));
  const explain = (text) => { message.textContent = text; message.hidden = !text; };
  function renderFlow() {
    flowTitle.textContent = flowBasis === 'mass' ? 'Mass flow' : 'Molar flow'; flowInput.setAttribute('aria-label', flowTitle.textContent);
    flowInput.value = Number.isFinite(givenFlow) ? String(givenFlow / flowUnits[flowBasis][flowUnit]) : '';
    flowInput.setCustomValidity(givenFlow === 0 ? 'Flow must be greater than zero.' : '');
    unitChoice.replaceChildren();
    for (const unit of Object.keys(flowUnits[flowBasis])) { const option = node('option', '', unit); option.value = unit; unitChoice.append(option); }
    unitChoice.value = flowUnit;
  }
  function updateTotal() {
    const sum = compounds.reduce((value, id) => value + draftFractions[id], 0), valid = validComposition(draftFractions);
    total.classList.toggle('inspector-warning', !valid);
    total.textContent = Number.isFinite(sum) ? `${compositionBasis === 'mass' ? 'Mass' : 'Mole'} fractions sum: ${displayed(sum)}${valid ? ' · Sum is 1' : ' · Adjust the sum to 1; values are not normalized'}` : 'Enter a fraction for every compound.';
  }
  function renderFractions() { for (const [id, input] of fractionInputs) input.value = Number.isFinite(draftFractions[id]) ? String(draftFractions[id]) : ''; updateTotal(); }
  function requireComposition() {
    if (validComposition(draftFractions)) return true;
    explain('Molar conversion requires fractions between 0 and 1, summing to 1. Correct the composition first; your draft inputs are retained.');
    return false;
  }
  for (const [id, input] of fractionInputs) input.addEventListener('input', () => {
    explain(''); draftFractions[id] = input.value === '' ? undefined : Number(input.value);
    if (compositionBasis === 'mass') massFractions = { ...draftFractions };
    else if (validComposition(draftFractions)) massFractions = convertFractions(draftFractions, 'mole', 'mass', molecularWeights);
    if (flowBasis === 'mole' && validComposition(draftFractions) && Number.isFinite(givenFlow)) massFlow = molarToMassFlow(givenFlow, massFractions, molecularWeights);
    updateTotal();
  });
  flowInput.addEventListener('input', () => {
    explain(''); givenFlow = flowInput.value === '' ? undefined : Number(flowInput.value) * flowUnits[flowBasis][flowUnit];
    flowInput.setCustomValidity(givenFlow === 0 ? 'Flow must be greater than zero.' : '');
    if (flowBasis === 'mass') massFlow = givenFlow;
    else if (validComposition(draftFractions)) massFlow = molarToMassFlow(givenFlow, massFractions, molecularWeights);
  });
  compositionChoice.addEventListener('change', () => {
    if (!requireComposition()) { compositionChoice.value = compositionBasis; return; }
    draftFractions = compositionChoice.value === 'mass' ? { ...massFractions } : convertFractions(massFractions, 'mass', 'mole', molecularWeights);
    compositionBasis = compositionChoice.value; preferences.composition = compositionBasis; explain(''); renderFractions();
  });
  flowChoice.addEventListener('change', () => {
    if (!requireComposition() || !flowInput.reportValidity()) { flowChoice.value = flowBasis; return; }
    flowBasis = flowChoice.value; preferences.flow = flowBasis; flowUnit = preferences.units[flowBasis];
    givenFlow = flowBasis === 'mass' ? massFlow : massToMolarFlow(massFlow, massFractions, molecularWeights);
    explain(''); renderFlow();
  });
  unitChoice.addEventListener('change', () => {
    if (!flowInput.reportValidity()) { unitChoice.value = flowUnit; return; }
    flowUnit = unitChoice.value; preferences.units[flowBasis] = flowUnit; explain(''); renderFlow();
  });
  renderFlow(); renderFractions();
  if (!initialCompositionValid && (preferences.composition === 'mole' || preferences.flow === 'mole')) explain('The saved composition is incomplete, so mass basis is shown. Complete the composition to switch to molar basis.');
  return {
    read() {
      if (!flowInput.reportValidity()) return null;
      for (const input of fractionInputs.values()) if (!input.reportValidity()) return null;
      if ((compositionBasis === 'mole' || flowBasis === 'mole') && !requireComposition()) return null;
      return { massFlowKgPerS: massFlow, massFractions: { ...massFractions } };
    },
  };
}
