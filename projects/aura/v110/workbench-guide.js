import { inspectPropertyReadiness } from './shared/property-readiness.js';

export function setupModelingGuide({ getState, openProject, openEquipment, openChecks, openResults }) {
  const panel = document.createElement('section'); panel.className = 'modeling-guide'; panel.setAttribute('aria-label', 'Modeling guide');
  const heading = document.createElement('div'); heading.className = 'guide-heading';
  const title = document.createElement('strong'); title.textContent = 'Quick start';
  const close = document.createElement('button'); close.textContent = '×'; close.setAttribute('aria-label', 'Close quick start');
  heading.append(title, close);
  const list = document.createElement('ol'), note = document.createElement('p');
  const steps = [['Choose compounds & properties', openProject], ['Add feed, equipment & product', openEquipment], ['Connect streams & fill specifications', openChecks], ['Check & run', () => document.querySelector('#run').click()], ['Inspect results & save a copy', openResults]];
  for (const [label, action] of steps) {
    const row = document.createElement('li'), button = document.createElement('button'); button.textContent = label;
    button.addEventListener('click', action); row.append(button); list.append(row);
  }
  panel.append(heading, list, note); document.querySelector('.drawing-area').append(panel);
  const toggle = document.createElement('button'); toggle.id = 'open-modeling-guide'; toggle.textContent = 'Quick start';
  document.querySelector('.appbar-right').prepend(toggle);
  const setVisible = visible => { panel.hidden = !visible; toggle.setAttribute('aria-expanded', String(visible)); localStorage.setItem('aura-guide-hidden', String(!visible)); };
  toggle.addEventListener('click', () => setVisible(panel.hidden)); close.addEventListener('click', () => setVisible(false));
  panel.hidden = localStorage.getItem('aura-guide-hidden') !== 'false'; toggle.setAttribute('aria-expanded', String(!panel.hidden));
  return () => {
    const state = getState(), project = state.project;
    const propertyIssues = !inspectPropertyReadiness(project, globalThis.auraBrowserCapabilities).dataAvailable;
    const equipment = project.units.some(unit => unit.type === 'feed') && project.units.some(unit => unit.type === 'product') && project.units.some(unit => !['feed', 'product'].includes(unit.type));
    const currentResult = state.run.status === 'completed' && state.run.report?.identity?.physicalFingerprint === state.physicalFingerprint;
    const step = !project.compounds.length || propertyIssues ? 0 : !equipment ? 1 : !state.canRun ? 2 : currentResult ? 4 : 3;
    for (const [index, row] of [...list.children].entries()) { row.classList.toggle('done', index < step); row.classList.toggle('current', index === step); row.firstChild.setAttribute('aria-current', index === step ? 'step' : 'false'); }
    list.children[3].firstChild.disabled = !state.canRun || state.workerBusy;
    note.textContent = state.run.status === 'error' ? 'The calculation failed. Open Checks to locate the issue; a failed solve is not a validated result.'
      : currentResult ? 'Review balances, then use Project → Export to keep a project copy.' : step === 2 ? 'Open Checks; click an issue to locate its equipment or stream.' : 'Follow the steps or explore freely. Your project saves in this browser.';
  };
}
