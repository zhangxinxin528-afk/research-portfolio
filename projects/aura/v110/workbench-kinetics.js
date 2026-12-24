import { createReactionEditor } from './workbench-reaction.js';
import { DEFAULT_REACTION, validateReaction } from './shared/reaction.js';
import { validateKineticReactions } from './shared/kinetics.js';
import { reactionLibrary, inspectReactionRecord, prepareReactionData, reactionSourceMetadata } from './shared/reaction-data.js';

const node = (tag, text) => { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; return element; };
const number = input => input.value.trim() === '' ? NaN : Number(input.value);
const nextId = (prefix, entries) => { let index = 1; while (entries.some(entry => entry.id === `${prefix}${index}`)) index++; return `${prefix}${index}`; };

function field(parent, label, value, { text = false, min } = {}) {
  const wrapper = node('label'), input = node('input'); wrapper.className = 'field';
  input.type = text ? 'text' : 'number'; input.required = true;
  if (!text) input.step = 'any';
  if (min !== undefined) input.min = min;
  input.value = value ?? ''; input.setAttribute('aria-label', label);
  wrapper.append(node('span', label), input); parent.append(wrapper); return input;
}
function button(parent, label, action) {
  const item = node('button', label); item.type = 'button'; item.addEventListener('click', action); parent.append(item); return item;
}
function details(parent, title, open = false) {
  const element = node('details'); element.open = open; element.append(node('summary', title)); parent.append(element); return element;
}
function notice(parent, text) { const paragraph = node('p', text); paragraph.className = 'inspector-subtitle'; parent.append(paragraph); }
function bindTitle(card, input, placeholder, onChange = () => {}) {
  const refresh = () => {
    const heading = card.firstElementChild;
    heading.setAttribute('translate', input.value ? 'no' : 'yes');
    heading.textContent = input.value || placeholder;
  };
  input.addEventListener('input', () => { refresh(); onChange(); }); refresh();
}

// Edits remain local until Apply. IDs stay stable while user-facing names are editable.
export function createKineticsEditor(parent, project, catalog, onSave, { phases = ['vapor'], equilibrium = false, equilibriumPhases = ['vapor'], rateExpressions = false, catalystMassExpressions = false } = {}) {
  const form = node('form'), reactions = [], sets = [];
  notice(form, equilibrium ? 'Define kinetic or equilibrium reactions, then assign them to a reaction set. Each reactor uses one reaction type.' : 'Power-law kinetics. Rate is base-reactant consumption in mol/(m³·s); concentration is mol/m³. Enter kinetic data from a source appropriate to your reaction.');
  const reactionList = node('div'), setList = node('div'), errors = node('ul');
  errors.className = 'reaction-issues'; errors.setAttribute('role', 'status');
  form.append(reactionList);
  const library = details(form, 'Reaction data');
  const choice = node('select'); choice.setAttribute('aria-label', 'Reaction library');
  for (const record of reactionLibrary) {
    const option = node('option', record.name); option.value = record.id; choice.append(option);
  }
  const info = node('p'), load = button(library, 'Use reaction data', () => {
    const record = reactionLibrary.find(item => item.id === choice.value);
    addReaction({ ...structuredClone(record.reaction), id: nextId(record.reaction.type === 'kinetic' ? 'KR' : 'ER', reactions) }, undefined,
      { ...structuredClone(record.source), libraryRecordId: record.id, referenceReaction: structuredClone(record.reaction) });
  });
  const refreshLibrary = () => {
    const record = reactionLibrary.find(item => item.id === choice.value), state = inspectReactionRecord(record, project.compounds);
    const supported = record.reaction.type === 'equilibrium' ? equilibrium && equilibriumPhases.includes(record.reaction.phase)
      : phases.includes(record.reaction.phase) && (record.reaction.type === 'catalytic-expression' ? catalystMassExpressions : record.reaction.type !== 'kinetic-expression' || rateExpressions);
    load.disabled = !state.ready || !supported;
    load.dataset.unavailable = String(load.disabled);
    info.textContent = [record.source.scope, state.missingCompounds.length ? 'Add compounds: ' + state.missingCompounds.join(', ') : '',
      ...state.missingFormationData.map(issue => issue.message), !supported ? 'Reaction type or phase unavailable in this editor.' : '',
      record.source.url ?? '', record.source.pressureRangePa ? 'Source pressure: ' + record.source.pressureRangePa.join('–') + ' Pa.' : ''].filter(Boolean).join(' ');
  };
  library.append(choice, info); choice.value = reactionLibrary[0].id; choice.addEventListener('change', refreshLibrary); refreshLibrary();
  const file = node('input'); file.type = 'file'; file.accept = '.json,application/json'; file.setAttribute('aria-label', 'Import reaction data JSON'); library.append(file);
  notice(library, 'Import aura-reaction-data-v1 records with a complete reaction and source reference. Data stays in this draft until Apply. Imported references are user-supplied, not independently verified.');
  file.addEventListener('change', async () => {
    if (!file.files.length) return;
    try {
      const imported = prepareReactionData(JSON.parse(await file.files[0].text()), project.compounds);
      if (imported.some(({ reaction }) => reaction.type === 'equilibrium' ? !equilibrium || !equilibriumPhases.includes(reaction.phase)
        : !phases.includes(reaction.phase) || reaction.type === 'kinetic-expression' && !rateExpressions || reaction.type === 'catalytic-expression' && !catalystMassExpressions))
        throw Error('Imported reaction type or phase is unavailable in this editor.');
      for (const record of imported) {
        addReaction({ ...record.reaction, id: nextId(record.reaction.type === 'kinetic' ? 'KR' : 'ER', reactions) }, undefined,
          { ...record.source, imported: true, referenceReaction: structuredClone(record.reaction) });
      }
      errors.replaceChildren(); file.value = '';
    } catch (error) { errors.replaceChildren(node('li', error.message)); }
  });

  function lawEditor(parent, title, initial = {}) {
    const content = details(parent, title, true);
    const a = field(content, 'Arrhenius pre-exponential factor A', initial.preExponentialFactor, { min: 0 });
    const e = field(content, 'Activation energy / J/mol', initial.activationEnergyJPerMol);
    notice(content, 'A units: (mol/m³)^(1 − sum of reaction orders)/s. k = A exp(−E / RT), with E in J/mol.');
    const orders = new Map();
    for (const id of project.compounds) {
      const compound = catalog.find(item => item.id === id);
      orders.set(id, field(content, `${compound?.label ?? id} / ${compound?.formula ?? id}`, initial.orders?.[id] ?? 0, { min: 0 }));
    }
    return { element: content, read: () => ({ preExponentialFactor: number(a), activationEnergyJPerMol: number(e),
      orders: { ...initial.orders, ...Object.fromEntries([...orders].filter(([id, input]) => Object.hasOwn(initial.orders ?? {}, id) || number(input) !== 0)
        .map(([id, input]) => [id, number(input)])) } }) };
  }

  function refreshMembership() {
    for (const set of sets) {
      set.members.replaceChildren();
      for (const reaction of reactions) {
        const label = node('label'), check = node('input'); check.type = 'checkbox'; check.checked = set.reactionIds.includes(reaction.id);
        check.addEventListener('change', () => { set.reactionIds = check.checked ? [...set.reactionIds, reaction.id] : set.reactionIds.filter(id => id !== reaction.id); });
        const name = node('span', `${reaction.name.value || reaction.id} (${reaction.id})`); name.setAttribute('translate', 'no');
        label.append(check, name); set.members.append(label, node('br'));
      }
      if (!reactions.length) notice(set.members, 'Add a reaction before selecting set members.');
    }
  }

  function addReaction(initial, type = initial?.type ?? 'kinetic', source = project.provenance?.reactionData?.[initial?.id]) {
    const isEquilibrium = type === 'equilibrium', isCatalyst = type === 'catalytic-expression', isExpression = type === 'kinetic-expression' || isCatalyst;
    const title = isEquilibrium ? 'New equilibrium reaction' : isCatalyst ? 'New catalyst-mass reaction' : isExpression ? 'New rate-expression reaction' : 'New kinetic reaction';
    const id = initial?.id ?? nextId(isEquilibrium ? 'ER' : 'KR', reactions);
    const card = details(reactionList, initial?.name ?? title, !initial);
    notice(card, id);
    const name = field(card, 'Reaction name', initial?.name ?? '', { text: true });
    const phase = node('select'), phaseLabel = node('label'); phaseLabel.className = 'field';
    phase.required = true; phase.setAttribute('aria-label', 'Reaction phase');
    for (const value of isEquilibrium ? equilibriumPhases : phases) { const option = node('option', value === 'liquid' ? isEquilibrium ? 'Liquid (single phase)' : 'Liquid' : 'Vapor'); option.value = value; phase.append(option); }
    phase.value = initial?.phase ?? 'vapor'; phaseLabel.append(node('span', 'Reaction phase'), phase); card.append(phaseLabel);
    const stoichiometry = details(card, 'Stoichiometry and base reactant', !initial);
    const reactionEditor = createReactionEditor(stoichiometry, initial ?? { baseCompound: project.compounds[0] ?? '', stoichiometry: {} }, project.compounds, catalog, { DEFAULT_REACTION, validateReaction });
    let readModel;
    if (isEquilibrium) {
      notice(card, 'Fugacity-based equilibrium. Use the formation Gibbs energy data or enter a positive equilibrium constant for the stated temperature range. No kinetic rate is calculated.');
      notice(card, 'K applies to the complete stoichiometric equation, using fugacity divided by 101325 Pa.');
      const methodLabel = node('label'), method = node('select'); methodLabel.className = 'field';
      method.setAttribute('aria-label', 'Equilibrium constant'); method.required = true;
      for (const [value, label] of [['gibbs', 'From formation Gibbs energy'], ['constant', 'Specified constant']]) { const option = node('option', label); option.value = value; method.append(option); }
      method.value = initial?.equilibriumConstant?.method ?? 'gibbs'; methodLabel.append(node('span', 'Equilibrium constant'), method); card.append(methodLabel);
      const constant = field(card, 'Equilibrium constant value', initial?.equilibriumConstant?.value, { min: Number.MIN_VALUE });
      const showConstant = () => {
        constant.parentElement.hidden = method.value !== 'constant'; constant.disabled = method.value !== 'constant'; constant.required = method.value === 'constant';
        if (constant.disabled) constant.dataset.unavailable = 'true'; else delete constant.dataset.unavailable;
      };
      method.addEventListener('change', showConstant); showConstant();
      readModel = () => ({ basis: 'fugacity', equilibriumConstant: { method: method.value, ...(method.value === 'constant' ? { value: number(constant) } : {}) } });
    } else if (isExpression) {
      const wrapper = node('label'), input = node('textarea'); wrapper.className = 'field'; input.required = true;
      input.rows = 12; input.setAttribute('aria-label', 'Rate definition / JSON'); input.setAttribute('translate', 'no');
      input.value = initial?.rateExpression ? JSON.stringify(initial.rateExpression, null, 2) : '';
      wrapper.append(node('span', 'Rate definition / JSON'), input); card.append(wrapper);
      notice(card, 'Structured SI expression: declare concentration aliases, parameter units and a JSON expression tree. Match the phase and temperature range above.');
      notice(card, isCatalyst ? 'Base-reactant consumption in mol/[kgcat.s]. Declare catalyst-mass normalization and a kinetic source. Concentrations use one homogeneous reaction phase; interphase transport is not included.' : 'Rate is base-reactant consumption per reactor volume. Adsorption expressions describe a supplied rate law; multiphase transport and catalyst-mass normalization are not included.');
      const source = isCatalyst ? field(card, 'Kinetic data source', initial?.dataSource, { text: true }) : null;
      readModel = () => ({ basis: 'molar-concentration', rateExpression: JSON.parse(input.value), ...(isCatalyst ? { dataSource: source.value.trim() } : {}) });
    } else {
      const forward = lawEditor(card, 'Forward reaction orders and Arrhenius data', initial?.forward);
      const reversible = node('input'); reversible.type = 'checkbox'; reversible.checked = !!initial?.reverse;
      const reverseLabel = node('label'); reverseLabel.append(reversible, node('span', 'Enable reverse reaction')); card.append(reverseLabel);
      const reverse = lawEditor(card, 'Reverse reaction orders and Arrhenius data', initial?.reverse);
      const showReverse = () => {
        reverse.element.hidden = !reversible.checked;
        for (const input of reverse.element.querySelectorAll('input')) {
          input.required = reversible.checked; input.disabled = !reversible.checked;
          if (reversible.checked) delete input.dataset.unavailable; else input.dataset.unavailable = 'true';
        }
      };
      reversible.addEventListener('change', showReverse); showReverse();
      readModel = () => ({ basis: 'molar-concentration', forward: forward.read(), ...(reversible.checked ? { reverse: reverse.read() } : {}) });
    }
    const low = field(card, isEquilibrium ? 'Minimum equilibrium temperature / K' : 'Minimum kinetic temperature / K', initial?.temperatureRangeK?.[0], { min: Number.MIN_VALUE });
    const high = field(card, isEquilibrium ? 'Maximum equilibrium temperature / K' : 'Maximum kinetic temperature / K', initial?.temperatureRangeK?.[1], { min: Number.MIN_VALUE });
    notice(card, isEquilibrium ? 'Equilibrium results outside the specified temperature range fail the run checks.' : isExpression
      ? 'Expression domain errors and temperatures outside the declared data range fail the run.' : 'Outside this temperature range, the native kinetic model sets the reaction rate to zero.');
    const entry = { id, name, read() {
      const reaction = reactionEditor.read(); if (!reaction) return null;
      try { return { id, name: name.value.trim(), type, ...reaction, phase: phase.value, ...readModel(), temperatureRangeK: [number(low), number(high)] }; }
      catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        errors.append(node('li', `${id}: Invalid rate definition JSON.`)); return null;
      }
    } };
    reactions.push(entry);
    entry.source = source;
    if (entry.source) notice(card, `${entry.source.reference ?? entry.source.type ?? 'Reaction data source'}. ${entry.source.url ?? ''} ${entry.source.scope ?? ''}${entry.source.parametersModified ? ' Parameters were modified by the user; the source correlation no longer matches.' : ''}`);
    bindTitle(card, name, title, refreshMembership);
    button(card, 'Delete reaction', () => {
      reactions.splice(reactions.indexOf(entry), 1); card.remove();
      for (const set of sets) set.reactionIds = set.reactionIds.filter(value => value !== id);
      refreshMembership();
    });
    refreshMembership();
    return entry;
  }

  function addSet(initial) {
    const id = initial?.id ?? nextId('RS', sets), card = details(setList, initial?.name ?? 'New reaction set', !initial);
    notice(card, id);
    const name = field(card, 'Reaction set name', initial?.name ?? '', { text: true }), members = node('div'); card.append(members);
    const entry = { id, name, members, reactionIds: [...(initial?.reactionIds ?? [])] }; sets.push(entry);
    bindTitle(card, name, 'New reaction set');
    const remove = button(card, 'Delete reaction set', () => { sets.splice(sets.indexOf(entry), 1); card.remove(); });
    const bound = project.units.filter(unit => ['pfr', 'cstr', 'equilibrium_reactor'].includes(unit.type) && unit.spec.reactionSetId === id);
    if (bound.length) { remove.disabled = true; remove.dataset.unavailable = 'true'; notice(card, 'Reassign reactors before deleting their reaction set.'); notice(card, bound.map(unit => unit.tag).join(', ')); }
    refreshMembership();
  }

  button(form, 'Add kinetic reaction', () => addReaction());
  if (rateExpressions) button(form, 'Add rate-expression reaction', () => addReaction(undefined, 'kinetic-expression'));
  if (catalystMassExpressions) button(form, 'Add catalyst-mass reaction', () => addReaction(undefined, 'catalytic-expression'));
  if (equilibrium) button(form, 'Add equilibrium reaction', () => addReaction(undefined, 'equilibrium'));
  form.append(setList); button(form, 'Add reaction set', () => addSet());
  for (const reaction of project.reactions ?? []) addReaction(reaction);
  for (const set of project.reactionSets ?? []) addSet(set);
  form.append(errors);
  const actions = node('div'); actions.className = 'form-actions';
  const apply = node('button', 'Apply reactions and sets'); apply.type = 'submit'; apply.className = 'primary'; actions.append(apply); form.append(actions);
  form.addEventListener('invalid', event => { for (let element = event.target.parentElement; element && element !== form; element = element.parentElement) if (element.tagName === 'DETAILS') element.open = true; }, true);
  form.addEventListener('submit', async event => {
    event.preventDefault(); errors.replaceChildren();
    const values = reactions.map(entry => entry.read()); if (values.some(value => !value)) return;
    const reactionSets = sets.map(entry => ({ id: entry.id, name: entry.name.value.trim(), reactionIds: [...entry.reactionIds] }));
    const problems = validateKineticReactions({ ...project, reactions: values, reactionSets });
    if (problems.length) { errors.replaceChildren(...problems.map(problem => node('li', `${problem.path}: ${problem.message}`))); return; }
    const reactionData = Object.fromEntries(reactions.filter(entry => entry.source).map(entry => [entry.id, reactionSourceMetadata(entry.source, values.find(value => value.id === entry.id))]));
    await onSave({ reactions: values, reactionSets,
      ...(Object.keys(reactionData).length || project.provenance?.reactionData ? { provenance: { ...project.provenance, reactionData } } : {}) });
  });
  parent.append(form);
  return { form };
}
