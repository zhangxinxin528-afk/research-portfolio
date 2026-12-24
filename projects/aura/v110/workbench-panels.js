const groupStates = new Map();
export function beginInspector(parent, key) {
  for (const group of parent.querySelectorAll('.inspector-group')) groupStates.set(`${parent.dataset.groupKey}:${group.firstElementChild.dataset.groupTitle}`, group.open);
  parent.replaceChildren(); parent.dataset.groupKey = key;
}
export function inspectorGroup(parent, title, open = false) {
  const group = document.createElement('details'), heading = document.createElement('summary'), content = document.createElement('div');
  group.className = 'inspector-group'; group.open = groupStates.get(`${parent.dataset.groupKey}:${title}`) ?? open; heading.textContent = title; heading.dataset.groupTitle = title;
  content.className = 'inspector-group-content'; group.append(heading, content); parent.append(group); return content;
}
export function setupResultsExpansion(button, dock) {
  button.addEventListener('click', () => {
    const expanded = dock.classList.toggle('expanded');
    button.setAttribute('aria-expanded', String(expanded)); button.textContent = expanded ? 'Collapse results' : 'Expand results';
  });
}

export function setupPanelResizing(workspace, storage = localStorage) {
  const key = 'aura-panel-sizes', sizes = JSON.parse(storage.getItem(key) || '{}');
  for (const [name, size] of Object.entries(sizes)) workspace.style.setProperty(`--${name}-size`, `${size}px`);
  const library = workspace.querySelector('.library'), inspector = workspace.querySelector('.inspector');
  const dock = workspace.querySelector('.results-dock');
  for (const [name, panel, axis, direction, minimum, other] of [
    ['library', library, 'x', 1, 170, inspector],
    ['inspector', inspector, 'x', -1, 230, library],
    ['results', dock, 'y', -1, 125, null],
  ]) {
    const handle = document.createElement('div');
    handle.className = `panel-resizer ${name}-resizer`; handle.tabIndex = 0;
    handle.setAttribute('role', 'separator'); handle.setAttribute('aria-label', `Resize ${name} panel`);
    handle.setAttribute('aria-orientation', axis === 'x' ? 'vertical' : 'horizontal');
    handle.title = 'Drag to resize · Double-click to reset'; panel.append(handle);
    const measure = () => panel.getBoundingClientRect()[axis === 'x' ? 'width' : 'height'];
    const maximum = () => axis === 'y' ? panel.parentElement.clientHeight * .7
      : matchMedia('(max-width: 1000px)').matches ? workspace.clientWidth * .8
      : Math.min(workspace.clientWidth * (name === 'library' ? .35 : .4), workspace.clientWidth - other.getBoundingClientRect().width - 300);
    function apply(size) {
      sizes[name] = Math.round(Math.min(maximum(), Math.max(minimum, size)));
      workspace.style.setProperty(`--${name}-size`, `${sizes[name]}px`);
      handle.setAttribute('aria-valuemin', minimum); handle.setAttribute('aria-valuemax', Math.round(maximum()));
      handle.setAttribute('aria-valuenow', sizes[name]);
      if (name === 'results') {
        dock.classList.remove('expanded');
        const button = workspace.querySelector('#expand-results');
        button.setAttribute('aria-expanded', 'false'); button.textContent = 'Expand results';
      }
    }
    let drag;
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault(); drag = { pointer: event.pointerId, position: event[axis === 'x' ? 'clientX' : 'clientY'], size: measure() };
      handle.setPointerCapture(event.pointerId); document.body.classList.add('resizing-panels');
    });
    handle.addEventListener('pointermove', event => {
      if (drag?.pointer === event.pointerId) apply(drag.size + direction * (event[axis === 'x' ? 'clientX' : 'clientY'] - drag.position));
    });
    const finish = () => { drag = null; document.body.classList.remove('resizing-panels'); storage.setItem(key, JSON.stringify(sizes)); };
    handle.addEventListener('pointerup', finish); handle.addEventListener('pointercancel', finish);
    handle.addEventListener('keydown', event => {
      const delta = (axis === 'x' ? { ArrowLeft: -20, ArrowRight: 20 } : { ArrowUp: -20, ArrowDown: 20 })[event.key];
      if (!delta) return;
      event.preventDefault(); event.stopPropagation(); apply(measure() + direction * delta); finish();
    });
    handle.addEventListener('focus', () => {
      handle.setAttribute('aria-valuemin', minimum); handle.setAttribute('aria-valuemax', Math.round(maximum()));
      handle.setAttribute('aria-valuenow', Math.round(measure()));
    });
    handle.addEventListener('dblclick', () => {
      if (name === 'results' && dock.classList.contains('expanded')) workspace.querySelector('#expand-results').click();
      delete sizes[name]; workspace.style.removeProperty(`--${name}-size`); finish();
      handle.setAttribute('aria-valuenow', Math.round(measure()));
    });
    handle.setAttribute('aria-valuenow', Math.round(measure()));
  }
}
