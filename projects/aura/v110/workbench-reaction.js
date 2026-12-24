import { balanceReaction, standardReactionThermochemistry } from './shared/reaction-data.js';

const node = (tag, className, text) => { const item = document.createElement(tag); if (className) item.className = className; if (text !== undefined) item.textContent = text; return item; };

export function reactionEquation(reaction, catalog) {
  const side = sign => Object.entries(reaction.stoichiometry).filter(([, coefficient]) => Number.isFinite(coefficient) && coefficient * sign > 0).map(([id, coefficient]) => {
    const formula = catalog.find(compound => compound.id === id)?.formula ?? id;
    return `${Math.abs(coefficient) === 1 ? '' : `${Math.abs(coefficient)} `}${formula}`;
  }).join(' + ') || '—';
  return `${side(-1)} → ${side(1)}`;
}

export function createReactionEditor(parent, initialReaction, compounds, catalog, { DEFAULT_REACTION, validateReaction }) {
  const original = structuredClone(initialReaction === undefined ? DEFAULT_REACTION : initialReaction), originalCoefficients = original?.stoichiometry ?? {}, coefficients = new Map();
  const edited = new Set(), preserveSparse = initialReaction !== undefined && Object.keys(originalCoefficients).length > 0;
  const field = (label, input) => { const wrapper = node('label', 'field'); wrapper.append(node('span', '', label), input); parent.append(wrapper); };
  parent.append(node('p', 'inspector-subtitle', 'Stoichiometric coefficients: negative for reactants, positive for products, zero for inactive compounds. Values are saved as entered.'));
  for (const id of compounds) {
    const compound = catalog.find(item => item.id === id), input = node('input');
    input.type = 'number'; input.step = 'any'; input.required = true; input.name = `reaction.stoichiometry.${id}`;
    input.value = String(originalCoefficients[id] ?? 0);
    const label = compound ? `${compound.label} / ${compound.formula}` : id;
    input.setAttribute('aria-label', `${label} stoichiometric coefficient`); field(label, input); coefficients.set(id, input);
  }
  const base = node('select'); base.name = 'reaction.baseCompound'; base.required = true; base.setAttribute('aria-label', 'Base reactant');
  for (const id of compounds) {
    const compound = catalog.find(item => item.id === id), option = node('option', '', compound ? `${compound.label} / ${compound.formula}` : id);
    option.value = id; base.append(option);
  }
  base.value = original?.baseCompound ?? '';
  field('Base reactant', base);
  const equation = node('div', 'reaction-equation'), status = node('div', 'inspector-notice'), issues = node('ul', 'reaction-issues');
  equation.setAttribute('aria-label', 'Reaction equation'); status.setAttribute('role', 'status'); parent.append(equation, status, issues);
  const balance = node('button', 'secondary', 'Balance equation'); balance.type = 'button';
  const thermal = node('p', 'inspector-subtitle'); thermal.setAttribute('aria-label', 'Standard reaction thermochemistry');
  parent.append(balance, thermal);
  const missingCompounds = Object.fromEntries(Object.entries(originalCoefficients).filter(([id]) => !compounds.includes(id)));
  const draft = () => ({ baseCompound: base.value, stoichiometry: { ...missingCompounds, ...Object.fromEntries([...coefficients]
    .filter(([id, input]) => !preserveSparse || Object.hasOwn(originalCoefficients, id) || edited.has(id) || input.value.trim() === '' || Number(input.value) !== 0)
    .map(([id, input]) => [id, input.value.trim() === '' ? NaN : Number(input.value)])) } });
  function refresh() {
    const reaction = draft(), problems = validateReaction(reaction, compounds);
    for (const option of base.children) option.disabled = !(reaction.stoichiometry[option.value] < 0);
    base.setCustomValidity(''); for (const input of coefficients.values()) input.setCustomValidity('');
    equation.textContent = reactionEquation(reaction, catalog);
    status.textContent = problems.length ? 'Reaction specification has not passed prechecks' : 'Element balance passed. Reaction phase and available reactants are checked during the run.';
    status.className = `inspector-notice${problems.length ? ' inspector-warning' : ''}`;
    issues.replaceChildren(...problems.map(problem => node('li', '', problem.message)));
    thermal.textContent = '';
    if (!problems.length) {
      const data = standardReactionThermochemistry(reaction.stoichiometry);
      thermal.textContent = `298.15 K · Native ideal-gas standard state · ΔH° ${data.enthalpyKJPerMolReaction === null ? 'Unavailable' : data.enthalpyKJPerMolReaction.toPrecision(6) + ' kJ/mol reaction'} · ΔG° ${data.gibbsKJPerMolReaction === null ? 'Unavailable' : data.gibbsKJPerMolReaction.toPrecision(6) + ' kJ/mol reaction'}. Operating reaction heat uses the engine.`;
    }
    for (const problem of problems) {
      const input = problem.path.startsWith('stoichiometry.') ? coefficients.get(problem.path.slice('stoichiometry.'.length)) : base;
      if (input) input.setCustomValidity(problem.message);
    }
    return { reaction, problems };
  }
  for (const [id, input] of coefficients) input.addEventListener('input', () => { edited.add(id); refresh(); });
  balance.addEventListener('click', () => {
    try {
      const values = balanceReaction(draft().stoichiometry, base.value);
      for (const [id, input] of coefficients) if (Object.hasOwn(values, id) && values[id] !== 0) { input.value = values[id]; edited.add(id); }
      refresh();
    } catch (error) { issues.replaceChildren(node('li', '', error.message)); }
  });
  base.addEventListener('change', refresh); refresh();
  return { read() {
    const { reaction, problems } = refresh();
    if (problems.length) {
      const first = problems[0], input = first.path.startsWith('stoichiometry.') ? coefficients.get(first.path.slice('stoichiometry.'.length)) : base;
      input?.reportValidity(); return null;
    }
    return reaction;
  } };
}
