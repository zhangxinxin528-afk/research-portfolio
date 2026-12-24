import { symbolScale, withSymbolScale } from './workbench-symbols.js?v=ni1';
import { TYPES, svg, symbol, portPosition, visiblePorts, routeStream, pathData, placeStreamLabel } from './workbench-symbols.js?v=ni1';
import { unitOptions, fromSI, toSI } from './workbench-units.js';
import { duplicateUnits, layoutUnits, nudgeUnits, unitsInBox } from './workbench-selection.js?v=ni1';
import { setupRunHistory } from './workbench-history.js';
import { exportFlowsheet, serializeFlowsheetSvg } from './workbench-export.js';
import { createFeedEditor } from './workbench-feed.js';
import { unitStatus } from './workbench-status.js';
import { buildRunDiagnostics, columnFailureRows } from './shared/run-diagnostics.js';
import { buildEngineeringReport } from './workbench-report.js';
import { setupStudy } from './workbench-study.js';
import { setupDesignSpec } from './workbench-design-spec.js';
import { DEFAULT_REACTION, validateReaction } from './shared/reaction.js';
import { createReactionEditor, reactionEquation } from './workbench-reaction.js';
import { createKineticsEditor } from './workbench-kinetics.js';
import { setupBalancePanel } from './workbench-balance.js';
import { taskActive, taskStatusText, taskProgressText } from './workbench-task-state.js';
import { beginInspector, inspectorGroup, setupResultsExpansion, setupPanelResizing } from './workbench-panels.js';
import { setupElectrolytes } from './electrolytes.js';
import { mountPipeRating } from './workbench-pipe.js';
import { setupLanguageToggle } from './workbench-language.js';
import { setupWorkbenchAssistant } from './workbench-assistant.js';
import { nrtlPairs, NRTL_FIELDS, createNrtlThermo } from './shared/nrtl.js';
import { inspectMixtureData, fillMissingNrtlPairs, nrtlInputRecord } from './shared/mixture-data.js';
import { inspectPropertyReadiness } from './shared/property-readiness.js';
import { setupModelingGuide } from './workbench-guide.js';
import { inspectNrtlPair, selectNrtlPair } from './catalog/native-nrtl-bank.js';
import { getReactionDataConsistency } from './catalog/full-native-catalog.js';
import propertyReferences from './property-references.json' with { type: 'json' };
import mixturePropertyReferences from './mixture-property-references.json' with { type: 'json' };
import predictivePropertyReferences from './predictive-mixture-property-references.json' with { type: 'json' };
import reconciledPropertyReferences from './reconciled-property-references.json' with { type: 'json' };
import { assessPropertyReference, summarizePropertyAcceptance, groupPropertyReferences } from './shared/property-acceptance.js';

const $ = (selector) => document.querySelector(selector);
const canvas = $('#flowsheet');
const nickelStudio = globalThis.auraNickelStudio;
function focusNickel(kind,id) {
  select(kind,id);
  const s = state.project.streams.find(x=>x.id===id);
  const points = kind==='unit' ? state.project.units.filter(x=>x.id===id) :
    state.project.units.filter(x=>[s.source.unitId,s.target.unitId].includes(x.id));
  fitPoints(points);
}
const defaultStatusMessage = $('#status-message').textContent;
const snap = (value) => Math.round(value / 20) * 20;
const clone = (value) => structuredClone(value);
const node = (tag, className, text) => { const item = document.createElement(tag); if (className) item.className = className; if (text !== undefined) item.textContent = text; return item; };
const format = (value, decimals = 3) => Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: decimals }) : '—';
let state, selection = null, busy = false, drag = null, pendingPort = null, dock = 'streams', showValues = !nickelStudio;
let selectedUnits = new Set();
let issueHighlight = null;
let boxSelect = false;
let view = { x: 0, y: 0, width: 1000, height: 600 };
let routes = new Map(), pollTimer;
let thermoOptions = [], compoundCatalog = [], compoundMetadata = {}, savedProjects = [], savedProjectId = null;
let compositionBasis = 'mass';
let engineeringReportHtml = '';
let pipeRating;
const compoundLabel = (id) => { const compound = compoundCatalog.find((item) => item.id === id); return `${compound.label} / ${compound.formula}`; };
const displayUnits = { temperature: '°C', pressure: 'bar', flow: 'kg/h', molarFlow: 'mol/s', power: 'kW' };
let quantityFields = [];
function displayValue(value, dimension, unit = displayUnits[dimension]) {
  return fromSI(value, dimension, unit);
}
const watts = (kilowatts) => kilowatts == null ? undefined : kilowatts * 1000;
function quantityText(value, dimension, decimals = 3) { return Number.isFinite(value) ? `${format(displayValue(value, dimension), decimals)} ${displayUnits[dimension]}` : '—'; }
function changeDisplayUnit(dimension, unit) {
  displayUnits[dimension] = unit;
  quantityFields = quantityFields.filter((field) => field.input.isConnected);
  for (const field of quantityFields.filter((item) => item.dimension === dimension)) field.refresh();
  renderCanvas(); renderDock();
  for (const output of document.querySelectorAll('[data-quantity-result]')) output.textContent = quantityText(+output.dataset.quantityResult, output.dataset.dimension, 6);
}

function toast(message, error = false) {
  const item = node('div', `toast${error ? ' error' : ''}`, message);
  $('#toasts').append(item);
  setTimeout(() => item.remove(), 5500);
}
async function request(path, body) {
  if (globalThis.auraRequest) return globalThis.auraRequest(path, body);
  const response = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || `Request failed (${response.status})`);
  return result;
}
function running() { return state?.workerBusy || taskActive(state?.run); }
const renderBalance = setupBalancePanel(request, () => state);
function canBuildEngineeringReport() {
  const report = state?.run?.report;
  return Boolean(state?.run?.status === 'completed' && report?.status === 'PASS' && report.result && !report.resultStale && report.identity?.physicalFingerprint && report.identity.physicalFingerprint === state.physicalFingerprint);
}
async function mutate(path, body, message) {
  if (busy || running()) return;
  busy = true; updateControls();
  try {
    state = await request(path, body);
    pendingPort = null;
    clearIssueHighlight();
    if (selection && !state.project[selection.kind === 'unit' ? 'units' : 'streams'].some((item) => item.id === selection.id)) selection = null;
    selectedUnits = new Set([...selectedUnits].filter((id) => state.project.units.some((unit) => unit.id === id)));
    render();
    if (message) toast(message);
    schedulePoll();
    return true;
  } catch (error) {
    toast(error.message, true);
    state = await request('/api/v3/workspace');
    render();
  } finally { busy = false; updateControls(); }
}
function save(project, message) { return mutate('/api/v3/command', { type: 'set_project', project, expectedRevision: state.revision }, message); }
function schedulePoll() {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    try {
      const latest = await request('/api/v3/workspace');
      if (!busy && !drag && (latest.revision !== state?.revision || latest.run.runId !== state?.run.runId || latest.run.status !== state?.run.status || latest.run.stage !== state?.run.stage || latest.workerBusy !== state?.workerBusy)) {
        state = latest; if (state.run.status === 'error') dock = 'issues'; else if(nickelStudio && state.run.status==='completed' && dock==='issues')dock='streams';
        if (selection && !state.project[selection.kind === 'unit' ? 'units' : 'streams'].some(item => item.id === selection.id)) selection = null;
        selectedUnits = new Set([...selectedUnits].filter(id => state.project.units.some(unit => unit.id === id)));
        render();
      }
      schedulePoll();
    }
    catch (error) { toast(error.message, true); }
  }, running() ? 1000 : 2000);
}
function updateControls() {
  const locked = busy || running();
  $('#undo').disabled = locked || !state?.canUndo;
  $('#redo').disabled = locked || !state?.canRedo;
  $('#run').disabled = locked || !state?.canRun;
  $('#run').textContent = running() ? `◌ ${taskStatusText(state.task?.status ?? state.run.status) ?? 'Running'}…` : '▶ Run';
  $('#cancel-run').hidden = !running();
  $('#cancel-run').disabled = busy || (state?.task?.status ?? state?.run?.status) === 'cancelling';
  $('#run').title = nickelStudio ? 'Solve the current nickel sulfate flowsheet' : state?.canRun ? (globalThis.auraRequest ? 'Run on this computer in a browser Worker' : 'Run the DWSIM steady-state simulation') : 'Resolve model issues before running';
  for (const id of ['load-template', 'import', 'check', 'open-project-library']) $(`#${id}`).disabled = locked || !state;
  $('#export').disabled = !state || busy;
  $('#export-flowsheet').disabled = !state || busy;
  $('#open-run-history').disabled = !state || busy;
  $('#open-engineering-report').disabled = busy || !canBuildEngineeringReport();
  $('#open-study').disabled = busy || !state;
  $('#open-design-spec').disabled = busy || !state;
  $('#export-run-report').disabled = !(['completed', 'error', 'cancelled'].includes(state?.run?.status) && state.run.report);
  for (const button of document.querySelectorAll('[data-add]')) {
    button.disabled = locked || !browserAllowsUnit(button.dataset.add);
    button.draggable = !button.disabled;
  }
  for (const item of $('#inspector-content').querySelectorAll('input, textarea, select, button')) item.disabled = locked || item.dataset.emptySelection === 'true' || item.dataset.unavailable === 'true' || selectedUnits.size < Number(item.dataset.minSelection || 0);
  updateSymbolControls(locked);
  $('#save-status').textContent = busy ? 'Saving…' : running() ? 'Running · Editing locked' : state ? 'Saved locally' : 'Connecting…';
}
function render() {
  $('#project-title').textContent = state.project.name;
  $('#revision').textContent = `r${state.revision}`;
  const thermo = thermoOptions.find((option) => option.id === state.project.propertyMethod);
  $('#thermo-summary').textContent = `${thermo.label} · ${state.project.compounds.length} compounds${thermo.id === 'peng-robinson' ? ' · Validated reference cases' : ''}`;
  $('#sheet-summary').textContent = `${state.project.units.length} units / ${state.project.streams.length} streams`;
  $('#object-count').textContent = state.project.units.length;
  $('#stream-count').textContent = state.project.streams.length;
  $('#issue-count').textContent = state.issues.length;
  const status = state.run?.status;
  const browserStage = status === 'running' ? ({ 'runtime-bootstrap': 'Starting engine', 'solver-running': 'Solving', 'checking-results': 'Checking results' })[state.run.stage] : undefined;
  $('#run-state').textContent = (browserStage ?? taskStatusText(status) ?? ({ idle: state.archive.length ? 'Run required after changes' : 'Not run', completed: 'Completed', error: taskStatusText(state.run.report?.status) ?? 'Calculation or validation failed' })[status] ?? status ?? 'Not run') + taskProgressText({ ...state.run, task: state.task });
  $('#run-state').style.color = status === 'completed' ? '#178e7d' : status === 'error' ? '#bd625b' : '#81949f';
  $('#canvas-empty').hidden = state.project.units.length > 0;
  $('#selection-status').textContent = selectedUnits.size > 1 ? `Selected ${selectedUnits.size} units` : selection ? `Selected ${selection.kind === 'unit' ? 'Unit' : 'Stream'}` : 'Project settings';
  renderTree(); renderCanvas(); renderInspector(); renderDock(); updateControls(); if(nickelStudio)nickelStudio.render(state,focusNickel);else updateModelingGuide();
}
function browserAllowsUnit(type) {
  if(nickelStudio)return false;
  const capabilities = globalThis.auraBrowserCapabilities;
  return !capabilities || capabilities.units.includes(type)
    && (capabilities.propertyMethodUnits?.[state?.project.propertyMethod]?.includes(type) ?? true);
}
function renderPalette() {
  if(nickelStudio)return;
  for (const [type, info] of Object.entries(TYPES)) {
    const button = node('button', 'palette-item');
    const icon = svg('svg', { viewBox: '-60 -65 120 130', 'aria-hidden': 'true' }); icon.append(symbol(type));
    button.append(icon, node('span', '', info.label));
    if (info.ports) {
      button.dataset.add = type; button.draggable = true;
      button.title = `Click to add ${info.label}, or drag onto the canvas`;
      if (type === 'conversion_reactor') { button.title += ' · Fixed conversion · Validated reference cases'; button.append(node('small', '', 'Fixed conversion')); }
      if (type === 'recycle') { button.title += ' · Validated reference conditions'; button.append(node('small', '', 'Successive substitution')); }
      if (type === 'compressor' || type === 'expander') { button.title += ' · Validated reference cases'; button.append(node('small', '', type === 'compressor' ? 'Adiabatic compression' : 'Adiabatic expansion')); }
      button.addEventListener('click', () => addUnit(type, { x: view.x + view.width * .48, y: view.y + view.height * .45 }));
      button.addEventListener('dragstart', (event) => { event.dataTransfer.setData('application/forma-unit', type); event.dataTransfer.effectAllowed = 'copy'; });
      if (!browserAllowsUnit(type)) {
        button.disabled = true; button.draggable = false; button.title = `${info.label} · Browser migration pending`;
        button.append(node('small', '', 'Migration pending'));
      }
    } else { button.disabled = true; button.append(node('small', '', 'Not available')); }
    $('#palette').append(button);
  }
}
function renderTree() {
  const tree = $('#object-tree'), scrollTop=tree.scrollTop; tree.replaceChildren();
  for (const unit of state.project.units) {
    const button = node('button', `tree-item${selectedUnits.has(unit.id) ? ' selected' : ''}`);
    const identity = node('span', 'tree-object-label'); identity.append(node('strong', '', unit.tag), node('small', '', TYPES[unit.type].label));
    const icon = svg('svg', { class: 'tree-icon', viewBox: '-65 -70 130 140', 'aria-hidden': 'true' }); icon.append(symbol(unit.type));
    button.append(icon, identity, statusBadge(unitStatus(state, unit)));
    button.addEventListener('click', (event) => nickelStudio && !event.shiftKey ? focusNickel('unit',unit.id) : select('unit', unit.id, event.shiftKey)); tree.append(button);
  }
  tree.scrollTop=scrollTop;
}
function setView() { if(nickelStudio)canvas.classList.toggle('ni-overview',canvas.clientWidth/view.width < .62); canvas.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`); $('#zoom-value').textContent = `${Math.round(canvas.clientWidth / view.width * 100)}%`; }
function fit() {
  if (!state) return;
  fitPoints([...state.project.units, ...state.project.streams.flatMap((stream) => stream.waypoints || [])]);
}
function fitPoints(points) {
  points = points.flatMap(point => {
    const excess = symbolScale(point) - 1;
    if (excess <= 0) return [point];
    return [{ x: point.x - 100 * excess, y: point.y - 90 * excess },
      { x: point.x + 100 * excess, y: point.y + 105 * excess }];
  });
  const aspect = canvas.clientWidth / canvas.clientHeight;
  if (!points.length) { view = { x: 0, y: 0, width: canvas.clientWidth, height: canvas.clientHeight }; setView(); return; }
  const minX = Math.min(...points.map((item) => item.x)) - 120, maxX = Math.max(...points.map((item) => item.x)) + 120;
  const minY = Math.min(...points.map((item) => item.y)) - 110, maxY = Math.max(...points.map((item) => item.y)) + 125;
  const width = Math.max(maxX - minX, (maxY - minY) * aspect, canvas.clientWidth * .7);
  const height = width / aspect;
  view = { x: (minX + maxX - width) / 2, y: (minY + maxY - height) / 2, width, height }; setView();
}
function world(event) { const point = new DOMPoint(event.clientX, event.clientY); return point.matrixTransform(canvas.getScreenCTM().inverse()); }
function zoom(factor, center = { x: view.x + view.width / 2, y: view.y + view.height / 2 }) {
  const scale = canvas.clientWidth / (view.width * factor);
  if (scale < .2 || scale > 2.5) return;
  view = { x: center.x - (center.x - view.x) * factor, y: center.y - (center.y - view.y) * factor, width: view.width * factor, height: view.height * factor }; setView();
}
function renderCanvas() {
  const units = $('#unit-layer'), streams = $('#stream-layer'); units.replaceChildren(); streams.replaceChildren(); routes = new Map();
  const occupiedLabels = [];
  for (const stream of state.project.streams) {
    const points = routeStream(stream, state.project.units); routes.set(stream.id, points);
    const selected = selection?.kind === 'stream' && selection.id === stream.id;
    const group = svg('g', { class: `stream${selected ? ' selected' : ''}${issueHighlight?.streamIds.has(stream.id) ? ' issue-highlight' : ''}`, 'data-stream': stream.id });
    const d = pathData(points);
    group.append(svg('path', { class: 'stream-shadow', d }), svg('path', { class: 'stream-line', d }), svg('path', { class: 'stream-hit', d }));
    const label = placeStreamLabel(points, stream.tag, state.project.units, occupiedLabels); occupiedLabels.push(label);
    const labelX = label.x, labelY = label.y;
    group.append(svg('rect', { class: 'stream-label-bg', x: labelX - label.width / 2, y: labelY - label.height / 2, width: label.width, height: label.height }), svg('text', { class: 'stream-label', x: labelX, y: labelY + 3.5 }, stream.tag));
    const result = streamResult(stream.id);
    if (result && showValues) group.append(svg('text', { class: 'stream-values', x: labelX, y: labelY + 31 }, `${quantityText(result.temperatureK, 'temperature', 1)} · ${quantityText(result.pressurePa, 'pressure', 2)}`));
    if (selected && !running()) {
      // Drag an inner straight segment to set its route; endpoints stay attached to equipment.
      for (let i = 1; i < points.length - 2; i++) {
        const a = points[i], b = points[i + 1];
        if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 15) continue;
        group.append(svg('rect', { class: 'segment-handle', x: (a.x + b.x) / 2 - 4, y: (a.y + b.y) / 2 - 4, width: 8, height: 8, 'data-segment': i, 'data-stream': stream.id }));
      }
      if (points.length === 2) group.append(svg('rect', { class: 'segment-handle', x: (points[0].x + points[1].x) / 2 - 4, y: (points[0].y + points[1].y) / 2 - 4, width: 8, height: 8, 'data-segment': 'straight', 'data-stream': stream.id }));
      if (points.length === 3) group.append(svg('rect', { class: 'bend-handle', x: points[1].x - 4, y: points[1].y - 4, width: 8, height: 8, 'data-segment': 'bend', 'data-stream': stream.id }));
    }
    streams.append(group);
  }
  for (const unit of state.project.units) {
    const selected = selectedUnits.has(unit.id);
    const highlighted = issueHighlight?.unitIds.has(unit.id);
    const info = TYPES[unit.type], group = svg('g', { class: `equipment${selected ? ' selected' : ''}${highlighted ? ' issue-highlight' : ''}`, transform: `translate(${unit.x} ${unit.y})`, 'data-unit': unit.id });
    const scale = symbolScale(unit);
    if (scale !== 1) group.setAttribute('transform', `translate(${unit.x} ${unit.y}) scale(${scale})`);
    group.append(svg('rect', { class: 'equipment-hit', x: -66, y: -66, width: 132, height: 161, rx: 5 }));
    if (highlighted) group.append(svg('rect', { class: 'issue-outline', x: -69, y: -69, width: 138, height: 168, rx: 5 }));
    if (selected) group.append(svg('rect', { class: 'selection-box', x: -69, y: -69, width: 138, height: 168, rx: 5 }));
    const shape = symbol(unit.type); shape.setAttribute('transform', `rotate(${unit.rotation || 0})`); group.append(shape);
    const tagY = 79;
    group.append(svg('text', { class: 'equipment-tag', x: 0, y: tagY }, unit.tag), svg('text', { class: 'equipment-type', x: 0, y: tagY + 15 }, info.label));
    const status = unitStatus(state, unit), statusMark = svg('g', { class: `equipment-status tone-${status.tone}`, 'data-status': status.code });
    statusMark.append(svg('title', {}, `${unit.tag}: ${status.label}`), svg('circle', { cx: -25, cy: -79, r: 3 }), svg('text', { x: 4, y: -76, 'text-anchor': 'middle' }, status.label)); group.append(statusMark);
    for (const localPort of visiblePorts(unit, state.project.streams)) {
      // The parent SVG group already scales this local coordinate space.
      const port = portPosition({ ...unit, x: 0, y: 0, symbolScale: 1 }, localPort.name);
      const portGroup = svg('g', { 'data-port': port.name, 'data-unit': unit.id });
      portGroup.append(svg('title', {}, `${unit.tag} · ${port.label}`), svg('circle', { class: 'port-hit', cx: port.x, cy: port.y, r: 11 }), svg('circle', { class: `port${pendingPort?.unitId === unit.id && pendingPort.port === port.name ? ' pending' : ''}`, cx: port.x, cy: port.y, r: 3.5 }));
      portGroup.append(svg('text', { class: 'port-label', x: port.x + (port.dx === 0 ? 9 : port.dx * 5), y: port.y - 9, 'text-anchor': port.dx < 0 ? 'end' : 'start' }, port.label));
      group.append(portGroup);
    }
    if (selected && selectedUnits.size === 1 && !running() && !pendingPort) {
      for (const x of [-69, 69]) for (const y of [-69, 99]) {
        const handle = svg('g', { class: 'symbol-resize', 'data-resize': unit.id,
          transform: `translate(${x} ${y}) scale(${1 / scale})`, style: `cursor:${x*y > 0 ? 'nwse' : 'nesw'}-resize` });
        handle.append(svg('title', {}, 'Drag a corner to resize this symbol'),
          svg('rect', { x: -10, y: -10, width: 20, height: 20, fill: 'transparent' }),
          svg('rect', { class: 'resize-grip', x: -4.5, y: -4.5, width: 9, height: 9, rx: 2 }));
        group.append(handle);
      }
    }
    units.append(group);
  }
  updateSymbolControls(busy || running());
  canvas.classList.toggle('connecting', !!pendingPort);
  $('#connection-hint').hidden = !pendingPort;
  $('#connection-hint').textContent = 'Select a downstream inlet · Esc to cancel';
  if (!pendingPort) $('#gesture-layer').replaceChildren();
}
function clearIssueHighlight() {
  if (issueHighlight) { issueHighlight = null; $('#status-message').textContent = defaultStatusMessage; }
}
function select(kind, id, toggle = false) {
  clearIssueHighlight();
  if (kind === 'unit' && toggle) {
    if (selectedUnits.has(id)) selectedUnits.delete(id); else selectedUnits.add(id);
    id = [...selectedUnits].at(-1); selection = id ? { kind, id } : null;
  } else { selectedUnits = new Set(kind === 'unit' ? [id] : []); selection = kind ? { kind, id } : null; }
  renderTree(); renderCanvas(); renderInspector(); renderDock(); if (selection) openPanel('inspector');
  $('#selection-status').textContent = selectedUnits.size > 1 ? `Selected ${selectedUnits.size} units` : selection ? `${selection.kind === 'unit' ? 'Unit' : 'Stream'} · ${state.project[selection.kind === 'unit' ? 'units' : 'streams'].find((item) => item.id === selection.id).tag}` : 'Project settings';
}
function openPanel(name) {
  if (window.matchMedia('(max-width: 1000px)').matches) $('.workspace').classList.remove('library-open', 'inspector-open');
  if (name === 'library') $('.workspace').classList.remove('library-closed');
  $('.workspace').classList.add(`${name}-open`);
}
function nextId(prefix) { let index = 1; const all = [...state.project.units, ...state.project.streams]; while (all.some((item) => item.id === `${prefix}${index}`)) index++; return `${prefix}${index}`; }
function nextTag(prefix, collection) { let index = 101; while (collection.some((item) => item.tag === `${prefix}-${index}`)) index++; return `${prefix}-${index}`; }
async function addUnit(type, point) {
  if (busy || running()) return;
  if (!browserAllowsUnit(type)) return;
  const project = clone(state.project), id = nextId(type);
  const specs = { feed: { temperatureK: 298.15, pressurePa: 200000, massFlowKgPerS: 1, massFractions: Object.fromEntries(project.compounds.map((compound, index) => [compound, index === 0 ? 1 : 0])) }, product: {}, heater: { mode: 'outlet_temperature', outletTemperatureK: 333.15, pressureDropPa: 0 }, pump: { mode: 'outlet_pressure', outletPressurePa: 500000, efficiencyPercent: 75 }, valve: { mode: 'outlet_pressure', outletPressurePa: 101325 }, mixer: { pressureBehavior: 'minimum' }, flash: { mode: 'equilibrium' } };
  specs.heat_exchanger = { mode: 'heat_duty', heatDutyW: 50000, hotPressureDropPa: 0, coldPressureDropPa: 0 };
  specs.conversion_reactor = { mode: 'isothermal', conversionPercent: 50, pressureDropPa: 0,
    reaction: { baseCompound: state.project.compounds[0], stoichiometry: Object.fromEntries(state.project.compounds.map(id => [id, 0])) } };
  specs.splitter = { splitFraction: .5 };
  specs.pfr = { reactionSetId: project.reactionSets?.[0]?.id ?? '', mode: 'isothermal', volumeM3: .1, pressureDropPa: 0, volumeStepFraction: .05, solver: 'default' };
  specs.cstr = { reactionSetId: project.reactionSets?.[0]?.id ?? '', mode: 'isothermal', volumeM3: .1, pressureDropPa: 0 };
  specs.equilibrium_reactor = { reactionSetId: project.reactionSets?.find(set => set.reactionIds.every(id => project.reactions?.find(reaction => reaction.id === id)?.type === 'equilibrium'))?.id ?? '', mode: 'isothermal', pressureDropPa: 0 };
  specs.gibbs_reactor = { reactiveCompounds: [...project.compounds], phase: 'vapor', mode: 'isothermal', pressureDropPa: 0 };
  specs.solids_separator = { solidRecoveryPercent: 95, liquidRecoveryPercent: 90 };
  specs.three_phase_separator = { mode: 'equilibrium' };
  specs.recycle = { initial: { temperatureK: 300, pressurePa: 200000, massFlowKgPerS: .2, massFractions: Object.fromEntries(project.compounds.map((compound, index) => [compound, index === 0 ? 1 : 0])) }, maximumIterations: 100, temperatureToleranceK: .001, pressureTolerancePa: .1, massFlowToleranceKgPerS: 1e-9 };
  specs.compressor = { outletPressurePa: 500000, efficiencyPercent: 75 };
  specs.expander = { outletPressurePa: 101325, efficiencyPercent: 75 };
  specs.distillation_column = { stageCount: 20, feedStage: 10, refluxRatio: 2, bottomsMolarFlowMolPerS: 75, topPressurePa: 101325, pressureDropPa: 0, maximumIterations: 100, solvingMethod: 'bubble-point' };
  specs.absorption_column = { mode: 'absorption', stageCount: 5, feedStages: {}, topPressurePa: 101325, pressureDropPa: 0, maximumIterations: 200, solvingMethod: 'naphtali-sandholm' };
  let x = snap(point.x), y = snap(point.y);
  while (project.units.some((unit) => Math.abs(unit.x - x) < 90 && Math.abs(unit.y - y) < 110)) { x += 40; y += 40; }
  project.units.push({ id, type, tag: nextTag(TYPES[type].prefix, project.units), x, y, spec: specs[type], provenance: 'Palette default assumption' });
  selection = { kind: 'unit', id }; selectedUnits = new Set([id]);
  await save(project, `Added ${TYPES[type].label}. Review the specifications and connect the ports.`);
  openPanel('inspector');
}
function updateSymbolControls(locked) {
  const bar = document.querySelector('.symbol-size-controls');
  if (!bar || !state) return;
  const item = state.project.units.find(u => u.id === bar.dataset.forUnit);
  if (!item) return;
  const scale = symbolScale(item);
  bar.querySelector('[data-size="reset"]').textContent = Math.round(scale * 100) + '%';
  bar.querySelector('[data-size="smaller"]').disabled = locked || scale <= .5;
  bar.querySelector('[data-size="larger"]').disabled = locked || scale >= 3;
  bar.querySelector('[data-size="reset"]').disabled = locked || scale === 1;
}
function symbolControls(item) {
  const bar = node('div', 'symbol-size-controls');
  bar.dataset.forUnit = item.id;
  const label = node('span', '', 'Symbol size');
  label.title = 'Drag a corner to resize this symbol';
  bar.append(label);
  for (const [action, caption, title, step] of [['smaller', '−', 'Make symbol smaller', -.25],
    ['reset', Math.round(symbolScale(item)*100)+'%', 'Restore original size', 0], ['larger', '+', 'Make symbol larger', .25]]) {
    const button = node('button', '', caption);
    button.type = 'button'; button.title = title; button.dataset.size = action; button.setAttribute('aria-label', title);
    button.disabled = busy || running() || (step ? (step < 0 ? symbolScale(item) <= .5 : symbolScale(item) >= 3) : symbolScale(item) === 1);
    button.addEventListener('click', () => {
      if (busy || running() || drag || selection?.id !== item.id) return;
      const scale = step ? symbolScale(item) + step : 1;
      save(withSymbolScale(state.project, item.id, scale));
    });
    bar.append(button);
  }
  return bar;
}
async function rotateSelected() {
  if (selection?.kind !== 'unit' || busy || running()) return;
  const project = clone(state.project);
  for (const unit of project.units.filter((item) => selectedUnits.has(item.id))) unit.rotation = ((unit.rotation || 0) + 90) % 360;
  await save(project, `Rotated ${selectedUnits.size} units 90° clockwise`);
}
async function duplicateSelected() {
  if(nickelStudio)return toast('Nickel models use a fixed equipment set. You can reconnect streams.');
  if (selection?.kind !== 'unit' || busy || running()) return;
  const copied = duplicateUnits(state.project, selectedUnits);
  selectedUnits = copied.ids; selection = { kind: 'unit', id: [...selectedUnits].at(-1) };
  await save(copied.project, 'Copied the selected units and internal streams. Connect the external ports.');
}
async function arrangeSelected(operation) {
  if (busy || running()) return;
  await save(layoutUnits(state.project, selectedUnits, operation), 'Layout saved · Undo available');
}
async function nudgeSelected(dx, dy) {
  if (busy || running() || drag) return;
  await save(nudgeUnits(state.project, selectedUnits, dx, dy));
}
async function connectPort(unitId, portName) {
  if (busy || running()) return;
  if (issueHighlight) { clearIssueHighlight(); renderCanvas(); renderInspector(); }
  const unit = state.project.units.find((item) => item.id === unitId), port = TYPES[unit.type].ports.find((item) => item.name === portName);
  const occupied = state.project.streams.some((stream) => [stream.source, stream.target].some((end) => end.unitId === unitId && end.port === portName));
  if (occupied && nickelStudio) {
    pendingPort=null;
    const edge=state.project.streams.find(s=>[s.source,s.target].some(e=>e.unitId===unitId&&e.port===portName));
    select('stream',edge.id);return;
  }
  if (occupied) { toast('This port is connected. Select its stream to edit the connection.'); return; }
  if (!pendingPort) {
    if (port.direction !== 'out') { toast('Select an upstream outlet first.'); return; }
    pendingPort = { unitId, port: portName }; renderCanvas(); return;
  }
  if (port.direction !== 'in') { pendingPort = { unitId, port: portName }; renderCanvas(); return; }
  if (pendingPort.unitId === unitId) { toast('Cannot connect a unit to itself.'); return; }
  const project = clone(state.project), original=nickelStudio?.original(pendingPort);
  const id = original && !project.streams.some(x=>x.id===original.id) ? original.id : nextId('s');
  project.streams.push({ id, tag: original?.tag || nextTag('S', project.streams), source: pendingPort, target: { unitId, port: portName }, waypoints: [], provenance: 'User input' });
  selection = { kind: 'stream', id }; selectedUnits.clear(); pendingPort = null;
  await save(project, 'Stream connected');
}
function field(form, label, name, value, unit, options = {}) {
  const wrapper = node('label', 'field'); wrapper.append(node('span', '', label));
  const input = node('input'); input.name = name; input.type = options.text ? 'text' : 'number'; input.value = value ?? ''; input.required = true;
  if (!options.text) input.step = 'any';
  if (options.min !== undefined) input.min = options.min;
  if (options.max !== undefined) input.max = options.max;
  if (options.text) input.maxLength = options.maxLength || 80;
  if (unit) { const group = node('div', 'quantity-input'); group.append(input, node('span', 'quantity-unit', unit)); wrapper.append(group); } else wrapper.append(input);
  if (options.hint) wrapper.append(node('small', '', options.hint));
  form.append(wrapper); return input;
}
function quantityField(form, label, name, value, dimension, options = {}) {
  const input = field(form, label, name, '', null, { hint: options.hint });
  input.setAttribute('aria-label', label);
  const wrapper = input.parentElement, group = node('div', 'quantity-input'), choice = node('select');
  choice.setAttribute('aria-label', `${label} units`);
  for (const unit of Object.keys(unitOptions[dimension])) { const option = node('option', '', unit); option.value = unit; choice.append(option); }
  let siValue = value;
  const refresh = () => {
    choice.value = displayUnits[dimension];
    input.value = siValue === undefined ? '' : Number(displayValue(siValue, dimension).toPrecision(12));
    if (options.min !== undefined) input.min = displayValue(options.min, dimension);
  };
  // Keep the original SI number until the user edits it; changing units is display only.
  input.readSI = () => siValue;
  input.addEventListener('input', () => { siValue = input.value === '' ? undefined : toSI(+input.value, dimension, choice.value); });
  choice.addEventListener('change', () => changeDisplayUnit(dimension, choice.value));
  wrapper.insertBefore(group, input); group.append(input, choice);
  quantityFields.push({ dimension, input, refresh }); refresh();
  return input;
}
function quantityPair(parent, label, value, dimension) {
  const row = node('div', 'property-pair'), output = node('strong', '', quantityText(value, dimension, 6));
  output.dataset.quantityResult = value; output.dataset.dimension = dimension;
  row.append(node('span', '', label), output); parent.append(row);
}
function selectField(form, label, name, entries, value) {
  const wrapper = node('label', 'field'), input = node('select'); input.name = name; input.required = true;
  wrapper.append(node('span', '', label), input);
  for (const [id, text] of entries) { const option = node('option', '', text); option.value = id; input.append(option); }
  input.value = value; form.append(wrapper); return input;
}
function reactorThermalFields(form, spec, modes = ['isothermal', 'adiabatic', 'outlet-temperature']) {
  const entries = [['isothermal', 'Isothermal · inlet temperature'], ['adiabatic', 'Adiabatic'], ['outlet-temperature', 'Imposed outlet temperature']];
  const mode = selectField(form, 'Thermal mode', 'mode', entries.filter(([value]) => modes.includes(value)), spec.mode), thermal = node('div');
  const draw = () => {
    thermal.replaceChildren();
    if (mode.value === 'outlet-temperature') quantityField(thermal, 'Outlet temperature', 'outletTemperatureK', spec.outletTemperatureK, 'temperature', { min: Number.MIN_VALUE });
  };
  mode.addEventListener('change', draw); draw(); form.append(thermal);
  return { setModes(allowed) {
    const previous = mode.value;
    mode.replaceChildren(...entries.filter(([value]) => allowed.includes(value)).map(([value, label]) => { const option = node('option', '', label); option.value = value; return option; }));
    mode.value = allowed.includes(previous) ? previous : allowed[0]; draw();
  } };
}
function section(parent, label) { parent.append(node('div', 'form-section', label)); }
function pair(parent, label, value) { const row = node('div', 'property-pair'); row.append(node('span', '', label), node('strong', '', value)); parent.append(row); }
function statusBadge(status) { const badge = node('span', `unit-status tone-${status.tone}`, status.label); badge.dataset.status = status.code; return badge; }
function notice(parent, text, warning = false) { parent.append(node('div', `inspector-notice${warning ? ' inspector-warning' : ''}`, text)); }
function actions(form, remove) { const row = node('div', 'form-actions'), saveButton = node('button', 'primary', 'Apply changes'); saveButton.type = 'submit'; row.append(saveButton); if (remove) { const del = node('button', 'danger', 'Delete'); del.type = 'button'; del.addEventListener('click', deleteSelected); row.append(del); } form.append(row); }
function streamResult(id) { return state.run?.status === 'completed' ? state.run.report?.result?.streams?.[id] : null; }
function renderInspector() {
  pipeRating?.destroy(); pipeRating = null;
  quantityFields = [];
  const panel = $('#inspector-content'); beginInspector(panel, `${selection?.kind}:${selection?.id}`);
  if(globalThis.auraNickelStudio && selectedUnits.size<=1){
    const same=panel.dataset.nickelId===(selection?.id||'');
    const scroll=same?Number(panel.dataset.lastScroll||0):0;
    panel.dataset.nickelId=selection?.id||'';
    panel.onscroll=()=>panel.dataset.lastScroll=panel.scrollTop;
    nickelStudio.inspector({panel,state,selection,save,focus:focusNickel,resize:symbolControls,rotate:rotateSelected,remove:deleteSelected,toast,fit});
    panel.scrollTop=scroll;return;
  }
  if (selectedUnits.size > 1) {
    $('#inspector-title').setAttribute('translate', 'yes'); $('#inspector-title').textContent = `Selected ${selectedUnits.size} units`; $('#inspector-kind').textContent = 'SELECTION';
    panel.append(node('p', 'inspector-subtitle', state.project.units.filter((unit) => selectedUnits.has(unit.id)).map((unit) => unit.tag).join(' · ')));
    notice(panel, 'Drag a selected unit to move the group. Shift+click to adjust the selection. Copy includes internal streams.');
    const buttons = node('div', 'group-actions');
    for (const [text, action] of [['Rotate 90° clockwise', rotateSelected], ['Copy selected units', duplicateSelected], ['Delete selected units', deleteSelected], ['Clear selection', () => select(null)]]) { const button = node('button', text.startsWith('Delete') ? 'danger' : '', text); button.addEventListener('click', action); buttons.append(button); }
    if(nickelStudio){buttons.children[2].remove();buttons.children[1].remove()}
    panel.append(buttons);
    section(panel, 'Align unit centers');
    const alignment = node('div', 'alignment-actions');
    for (const [operation, label] of [['left', 'Left'], ['center-x', 'Center horizontally'], ['right', 'Right'], ['top', 'Top'], ['center-y', 'Center vertically'], ['bottom', 'Bottom'], ['distribute-x', 'Distribute horizontally'], ['distribute-y', 'Distribute vertically']]) {
      const button = node('button', '', label); button.dataset.minSelection = operation.startsWith('distribute') ? '3' : '2';
      button.addEventListener('click', () => arrangeSelected(operation)); alignment.append(button);
    }
    panel.append(alignment); notice(panel, 'Arrow keys move by 20; Shift+arrow moves by 100. Distribution requires at least three units.'); updateControls(); return;
  }
  if (!selection) { renderProjectInspector(panel); updateControls(); return; }
  const isUnit = selection.kind === 'unit', item = state.project[isUnit ? 'units' : 'streams'].find((value) => value.id === selection.id);
  $('#inspector-title').setAttribute('translate', 'no'); $('#inspector-title').textContent = item.tag;
  $('#inspector-kind').textContent = isUnit ? TYPES[item.type].code : 'MATERIAL STREAM';
  const subtitle = node('p', 'inspector-subtitle');
  if (isUnit) {
    const identity = node('span', '', ` · ${item.id}`); identity.setAttribute('translate', 'no');
    subtitle.append(node('span', '', TYPES[item.type].label), identity);
  } else subtitle.textContent = 'Material stream · Drag the green handles to adjust its route';
  panel.append(subtitle);
  if (isUnit) {
    const status = unitStatus(state, item), row = node('div', 'property-pair'); row.append(node('span', '', 'Unit status'), statusBadge(status)); panel.append(row);
    if (status.code === 'zero-flow') notice(panel, 'This boundary stream has zero mass flow and no phase properties. The calculation may still be valid.');
  }
  const form = node('form'); field(form, 'Tag', 'tag', item.tag, null, { text: true });
  if (isUnit) {
    form.append(symbolControls(item));
    const layout = node('div', 'form-actions'), rotate = node('button', '', `Rotate 90° · Current ${item.rotation || 0}°`), copy = node('button', '', 'Copy unit');
    rotate.type = copy.type = 'button'; rotate.title = 'Rotate 90° clockwise (R)'; copy.title = 'Copy specifications and orientation with a new tag (Ctrl+D)';
    rotate.addEventListener('click', rotateSelected); copy.addEventListener('click', duplicateSelected); layout.append(rotate, copy); form.append(layout);
    const spec = item.spec; let feedEditor, reactionEditor;
    if (item.type === 'feed') {
      section(form, 'Inlet conditions');
      quantityField(form, 'Temperature', 'temperatureK', spec.temperatureK, 'temperature', { min: .001 });
      quantityField(form, 'Pressure · Absolute', 'pressurePa', spec.pressurePa, 'pressure', { min: .001 });
      feedEditor = createFeedEditor(form, spec, state.project.compounds, compoundCatalog);
    } else if (item.type === 'heater') {
      section(form, 'Thermal specifications');
      const label = node('label', 'field'); label.append(node('span', '', 'Mode'));
      const mode = node('select'); mode.name = 'mode';
      for (const [value, text] of [['outlet_temperature', 'Outlet temperature'], ['heat_duty', 'Heat duty']]) { const option = node('option', '', text); option.value = value; mode.append(option); }
      mode.value = spec.mode; label.append(mode); form.append(label);
      const thermal = node('div');
      const drawThermal = () => { thermal.replaceChildren(); if (mode.value === 'heat_duty') quantityField(thermal, 'Heat duty', 'heatDutyW', spec.heatDutyW ?? 10000, 'power', { hint: 'Positive heats; negative cools. The engine calculates the outlet temperature.' }); else quantityField(thermal, 'Outlet temperature', 'outletTemperatureK', spec.outletTemperatureK ?? 333.15, 'temperature', { min: .001, hint: 'The engine calculates the heat duty.' }); };
      mode.addEventListener('change', drawThermal); drawThermal(); form.append(thermal);
      quantityField(form, 'Pressure drop', 'pressureDropPa', spec.pressureDropPa, 'pressure', { min: 0 });
    } else if (item.type === 'pump') {
      section(form, 'Pump specifications');
      const label = node('label', 'field'); label.append(node('span', '', 'Mode'));
      const mode = node('select'); mode.name = 'mode';
      for (const [value, text] of [['outlet_pressure', 'Outlet pressure'], ['pressure_increase', 'Pressure increase']]) { const option = node('option', '', text); option.value = value; mode.append(option); }
      mode.value = spec.mode; label.append(mode); form.append(label);
      const pressure = node('div');
      const drawPressure = () => { pressure.replaceChildren(); if (mode.value === 'pressure_increase') quantityField(pressure, 'Pressure increase', 'pressureIncreasePa', spec.pressureIncreasePa ?? 300000, 'pressure', { min: .001 }); else quantityField(pressure, 'Outlet pressure · Absolute', 'outletPressurePa', spec.outletPressurePa ?? 500000, 'pressure', { min: .001 }); };
      mode.addEventListener('change', drawPressure); drawPressure(); form.append(pressure);
      field(form, 'Adiabatic efficiency', 'efficiencyPercent', spec.efficiencyPercent, '%', { min: .001, max: 100 });
      notice(form, 'Liquid pressure increase. Specify all inputs and an outlet pressure above the inlet. The engine calculates outlet temperature and shaft power.');
    } else if (item.type === 'compressor' || item.type === 'expander') {
      const compressing = item.type === 'compressor';
      section(form, `${TYPES[item.type].label} specifications · Adiabatic`);
      quantityField(form, 'Outlet pressure · Absolute', 'outletPressurePa', spec.outletPressurePa, 'pressure', { min: Number.MIN_VALUE });
      field(form, 'Isentropic efficiency', 'efficiencyPercent', spec.efficiencyPercent, '%', { min: Number.MIN_VALUE, max: 100 });
      notice(form, `Gas ${compressing ? 'compression' : 'expansion'}. Outlet pressure must be ${compressing ? 'above' : 'below'} inlet pressure. The engine calculates outlet temperature and shaft power. Positive power represents ${compressing ? 'power consumption' : 'power generation'}.`);
      notice(form, 'Reference cases verified for pressure, efficiency, energy balance and native file reopening. Liquid inlets and invalid pressure directions fail validation.');
    } else if (item.type === 'valve') {
      section(form, 'Valve specifications');
      const label = node('label', 'field'); label.append(node('span', '', 'Mode'));
      const mode = node('select'); mode.name = 'mode';
      for (const [value, text] of [['outlet_pressure', 'Outlet pressure'], ['pressure_drop', 'Pressure drop']]) { const option = node('option', '', text); option.value = value; mode.append(option); }
      mode.value = spec.mode; label.append(mode); form.append(label);
      const pressure = node('div');
      const drawPressure = () => { pressure.replaceChildren(); if (mode.value === 'pressure_drop') quantityField(pressure, 'Pressure drop', 'pressureDropPa', spec.pressureDropPa ?? 100000, 'pressure', { min: 0 }); else quantityField(pressure, 'Outlet pressure · Absolute', 'outletPressurePa', spec.outletPressurePa ?? 101325, 'pressure', { min: .001 }); };
      mode.addEventListener('change', drawPressure); drawPressure(); form.append(pressure);
      notice(form, 'Isenthalpic throttling. Outlet pressure must be below inlet pressure. The engine calculates outlet temperature and phase state.');
    } else if (item.type === 'absorption_column') {
      section(form, 'Equilibrium stage column');
      const modes = globalThis.auraBrowserMigration?.capabilities.stageColumnModes ?? (globalThis.auraBrowserMigration ? ['absorption', 'stripping'] : ['absorption', 'stripping', 'liquid-liquid']);
      const mode = selectField(form, 'Mode', 'mode', [['absorption', 'Absorption'], ['stripping', 'Stripping'], ['liquid-liquid', 'Liquid extraction']].filter(([value]) => modes.includes(value)), spec.mode);
      field(form, 'Stages', 'stageCount', spec.stageCount, '', { min: 4, max: 100, step: 1 });
      for (const stream of state.project.streams.filter(stream => stream.target.unitId === item.id))
        field(form, `${stream.tag} · Feed stage`, `feed-stage:${stream.id}`, spec.feedStages?.[stream.id] ?? (stream.target.port === 'in' ? 1 : spec.stageCount), '', { min: 1, max: 100, step: 1 });
      quantityField(form, 'Top pressure', 'topPressurePa', spec.topPressurePa, 'pressure', { min: .001 });
      quantityField(form, 'Column pressure drop', 'pressureDropPa', spec.pressureDropPa, 'pressure', { min: 0 });
      field(form, 'Iteration limit', 'maximumIterations', spec.maximumIterations, '', { min: 1, max: 500, step: 1 });
      const initial = inspectorGroup(form, 'Stage initial estimates'), profile = node('textarea'); profile.name = 'initialEstimates'; profile.rows = 8;
      profile.setAttribute('aria-label', 'Stage initial estimates JSON'); profile.value = spec.initialEstimates ? JSON.stringify(spec.initialEstimates, null, 2) : '';
      initial.append(profile); notice(initial, 'Use temperatureK, phase1MolarFlowMolPerS, phase2MolarFlowMolPerS, phase1Composition and phase2Composition arrays. Composition columns follow the project compound order. These are initial guesses; actual phase equilibrium is checked after solving.');
      const showInitial = () => { initial.hidden = mode.value !== 'liquid-liquid'; profile.disabled = initial.hidden; profile.required = !initial.hidden; };
      mode.addEventListener('change', showInitial); showInitial();
      notice(form, 'Adiabatic, nonreactive equilibrium stages. Connect 2–6 feeds, including top and bottom stages, and both products. Review actual phase residuals after solving.');
    } else if (item.type === 'distillation_column') {
      section(form, 'Column specifications');
      field(form, 'Stages', 'stageCount', spec.stageCount, '', { min: 3, max: 100, step: 1 });
      field(form, 'Feed stage', 'feedStage', spec.feedStage, '', { min: 2, max: spec.stageCount - 1, step: 1 });
      field(form, 'Reflux ratio', 'refluxRatio', spec.refluxRatio, '', { min: .001 });
      quantityField(form, 'Bottoms flow', 'bottomsMolarFlowMolPerS', spec.bottomsMolarFlowMolPerS, 'molarFlow', { min: .001 });
      quantityField(form, 'Top pressure', 'topPressurePa', spec.topPressurePa, 'pressure', { min: .001 });
      quantityField(form, 'Column pressure drop', 'pressureDropPa', spec.pressureDropPa, 'pressure', { min: 0 });
      field(form, 'Iteration limit', 'maximumIterations', spec.maximumIterations, '', { min: 1, max: 500, step: 1 });
      if (state.project.propertyMethod === 'peng-robinson' && globalThis.auraBrowserCapabilities?.columnSolvers?.includes('naphtali-sandholm')) {
        const label = node('label', 'field'); label.append(node('span', '', 'Solver'));
        const solver = node('select'); solver.name = 'solvingMethod';
        for (const [value, text] of [['bubble-point', 'Bubble point'], ['naphtali-sandholm', 'Naphtali–Sandholm']]) { const option = node('option', '', text); option.value = value; solver.append(option); }
        solver.value = spec.solvingMethod; label.append(solver); form.append(label);
      }
      if (globalThis.auraBrowserCapabilities?.columnProfileReuse) {
        const label = node('label', 'compound-choice'), reuse = node('input');
        reuse.type = 'checkbox'; reuse.name = 'reuseConvergedProfile'; reuse.checked = spec.reuseConvergedProfile === true;
        label.append(reuse, node('span', '', 'Reuse converged profile')); form.append(label);
      }
      notice(form, 'Total condenser. Stage 1 is the condenser; the last stage is the reboiler.');
    } else if (item.type === 'heat_exchanger') {
      section(form, 'Heat exchanger specifications');
      const label = node('label', 'field'); label.append(node('span', '', 'Mode'));
      const mode = node('select'); mode.name = 'mode';
      for (const [value, text] of [['heat_duty', 'Heat duty'], ['hot_outlet_temperature', 'Hot outlet temperature'], ['ua', 'U and area'], ['area', 'Size area']]) { const option = node('option', '', text); option.value = value; mode.append(option); }
      mode.value = spec.mode; label.append(mode); form.append(label);
      const thermal = node('div');
      const drawThermal = () => {
        thermal.replaceChildren();
        if (['hot_outlet_temperature', 'area'].includes(mode.value)) quantityField(thermal, 'Hot outlet temperature', 'hotOutletTemperatureK', spec.hotOutletTemperatureK ?? 330, 'temperature', { min: .001 });
        if (mode.value === 'heat_duty') quantityField(thermal, 'Heat duty · Hot → Cold', 'heatDutyW', spec.heatDutyW ?? 50000, 'power', { min: .001 });
        if (['ua', 'area'].includes(mode.value)) field(thermal, 'Overall heat-transfer coefficient', 'overallCoefficientWPerM2K', spec.overallCoefficientWPerM2K ?? 500, 'W/(m²·K)', { min: Number.MIN_VALUE });
        if (mode.value === 'ua') field(thermal, 'Heat-transfer area', 'areaM2', spec.areaM2 ?? 2, 'm²', { min: Number.MIN_VALUE });
      };
      mode.addEventListener('change', drawThermal); drawThermal(); form.append(thermal);
      selectField(form, 'Flow direction', 'flowDirection', [['counter-current', 'Counter-current'], ['co-current', 'Co-current']], spec.flowDirection ?? 'counter-current');
      quantityField(form, 'Hot pressure drop', 'hotPressureDropPa', spec.hotPressureDropPa, 'pressure', { min: 0 });
      quantityField(form, 'Cold pressure drop', 'coldPressureDropPa', spec.coldPressureDropPa, 'pressure', { min: 0 });
      notice(form, 'Separate hot and cold channels without mixing or ambient heat loss. U and area calculate both outlets; area sizing uses U and the hot outlet temperature.');
    } else if (['equilibrium_reactor', 'gibbs_reactor'].includes(item.type)) {
      const isEquilibrium = item.type === 'equilibrium_reactor';
      let reactionSet, gibbsPhase;
      section(form, isEquilibrium ? 'Equilibrium reactor specifications' : 'Gibbs reactor specifications');
      if (isEquilibrium) {
        reactionSet = selectField(form, 'Reaction set', 'reactionSetId', [['', 'Select a reaction set'], ...(state.project.reactionSets ?? []).filter(set => set.reactionIds.every(id => state.project.reactions?.find(reaction => reaction.id === id)?.type === 'equilibrium')).map(set => [set.id, `${set.name} (${set.id})`])], spec.reactionSetId);
        const edit = node('button', '', 'Edit reactions and sets'); edit.type = 'button'; edit.addEventListener('click', openKinetics); form.append(edit);
      } else {
        const phases = globalThis.auraBrowserMigration?.capabilities.gibbsPhases ?? (globalThis.auraBrowserMigration ? ['vapor'] : ['vapor', 'liquid']);
        gibbsPhase = selectField(form, 'Reaction phase', 'phase', phases.map(phase => [phase, phase === 'liquid' ? 'Liquid (single phase)' : 'Vapor']), spec.phase);
        section(form, 'Reactive compounds');
        for (const id of state.project.compounds) {
          const label = node('label', 'compound-choice'), check = node('input'); check.type = 'checkbox'; check.name = 'reactiveCompounds'; check.value = id;
          check.checked = spec.reactiveCompounds.includes(id); label.append(check, node('span', '', compoundLabel(id))); form.append(label);
        }
        notice(form, 'Selected compounds participate in Gibbs energy minimization. Unselected compounds remain inert. Formation data and element balances are checked during the run.');
      }
      const thermal = reactorThermalFields(form, spec);
      const allModes = ['isothermal', 'adiabatic', 'outlet-temperature'];
      const liquidModes = globalThis.auraBrowserMigration
        ? globalThis.auraBrowserMigration.capabilities[isEquilibrium ? 'liquidEquilibriumModes' : 'liquidGibbsModes'] ?? ['isothermal'] : allModes;
      if (isEquilibrium) {
        const updateModes = () => {
          const set = state.project.reactionSets?.find(set => set.id === reactionSet.value);
          const liquid = state.project.reactions?.some(reaction => set?.reactionIds.includes(reaction.id) && reaction.phase === 'liquid');
          thermal.setModes(liquid ? liquidModes : allModes);
        };
        reactionSet.addEventListener('change', updateModes); updateModes();
      } else {
        const updateModes = () => thermal.setModes(gibbsPhase.value === 'liquid' ? liquidModes : allModes);
        gibbsPhase.addEventListener('change', updateModes); updateModes();
      }
      quantityField(form, 'Pressure drop', 'pressureDropPa', spec.pressureDropPa, 'pressure', { min: 0 });
      notice(form, isEquilibrium ? 'Vapor uses Peng–Robinson; homogeneous liquid uses Peng–Robinson or complete sourced NRTL pairs. Connect both phase outlets. K uses fugacity divided by 101325 Pa.' : 'Homogeneous Gibbs equilibrium. Vapor uses Peng–Robinson; liquid uses Peng–Robinson or complete sourced NRTL pairs. Connect both phase outlets. Equilibrium predicts the final state, not reaction rates or reactor size.');
    } else if (['pfr', 'cstr'].includes(item.type)) {
      const isPfr = item.type === 'pfr';
      const catalystMassExpressions = (globalThis.auraBrowserMigration?.capabilities.reactionTypes ?? []).includes('catalytic-expression');
      section(form, isPfr ? 'Plug-flow reactor specifications' : 'Stirred-tank reactor specifications');
      const reactionSet = selectField(form, 'Reaction set', 'reactionSetId', [['', 'Select a reaction set'], ...(state.project.reactionSets ?? []).filter(set => set.reactionIds.every(id => ['kinetic', 'kinetic-expression', ...(catalystMassExpressions ? ['catalytic-expression'] : [])].includes(state.project.reactions?.find(reaction => reaction.id === id)?.type))).map(set => [set.id, `${set.name} (${set.id})`])], spec.reactionSetId);
      const edit = node('button', '', 'Edit kinetic reactions and sets'); edit.type = 'button'; edit.addEventListener('click', openKinetics); form.append(edit);
      const volume = field(form, 'Reactor volume', 'volumeM3', spec.volumeM3, 'm³', { min: Number.MIN_VALUE });
      if (catalystMassExpressions) {
        const catalyst = inspectorGroup(form, 'Catalyst inventory');
        field(catalyst, 'Catalyst mass', 'catalystMassKg', spec.catalystMassKg, 'kg', { min: Number.MIN_VALUE });
        field(catalyst, 'Catalyst inventory source', 'catalystDataSource', spec.catalystDataSource, '', { text: true, maxLength: 2048 });
        if (isPfr) field(catalyst, 'Bed void fraction', 'catalystVoidFraction', spec.catalystVoidFraction, '', { min: 0, max: 1 });
        notice(catalyst, isPfr ? 'Volume is the total bed volume. Enter catalyst mass and void fraction separately; loading is mass / total bed volume.' : 'The rate is multiplied by the catalyst mass once. Reaction extent for heat is divided by the absolute base-reactant coefficient.');
        const updateCatalyst = () => {
          const set = state.project.reactionSets?.find(set => set.id === reactionSet.value);
          const mass = set?.reactionIds.some(id => state.project.reactions.find(reaction => reaction.id === id)?.type === 'catalytic-expression') ?? false;
          catalyst.parentElement.hidden = !mass;
          for (const input of catalyst.querySelectorAll('input')) {
            input.required = mass; input.disabled = !mass;
            if (mass) delete input.dataset.unavailable; else input.dataset.unavailable = 'true';
          }
          volume.parentElement.parentElement.firstElementChild.textContent = mass && isPfr ? 'Total bed volume' : 'Reactor volume';
        };
        reactionSet.addEventListener('change', updateCatalyst); updateCatalyst();
      }
      const cstrModes = globalThis.auraBrowserMigration?.capabilities.kinetics?.cstrModes ?? (globalThis.auraBrowserMigration ? ['isothermal'] : ['isothermal', 'adiabatic']);
      reactorThermalFields(form, spec, isPfr ? undefined : cstrModes);
      quantityField(form, 'Pressure drop', 'pressureDropPa', spec.pressureDropPa, 'pressure', { min: 0 });
      if (isPfr) {
        field(form, 'Axial volume step fraction', 'volumeStepFraction', spec.volumeStepFraction, '', { min: Number.MIN_VALUE, max: 1 });
        const kinetics = globalThis.auraBrowserMigration?.capabilities.kinetics;
        const solvers = kinetics?.pfrSolvers ?? (globalThis.auraBrowserMigration ? ['default', 'aura-rk45'] : ['default', 'bdf', 'aura-rk45']);
        selectField(form, 'ODE solver', 'solver', [['default', 'Native default'], ['bdf', 'BDF · stiff'], ['aura-rk45', 'AURA RK45 · non-stiff']].filter(([value]) => solvers.includes(value)), spec.solver);
        if (!globalThis.auraBrowserMigration || kinetics?.pfrOdeTolerances) {
          const numerical = inspectorGroup(form, 'Numerical controls');
          for (const [key, label, fallback, unit] of [['odeAbsoluteTolerance', 'ODE absolute tolerance', 1e-6, 'mol/s'], ['odeRelativeTolerance', 'ODE relative tolerance', 1e-3, '']]) {
            const input = field(numerical, label, key, spec[key], unit, { min: Number.MIN_VALUE });
            input.required = false; input.placeholder = 'Default: ' + fallback;
          }
          notice(numerical, 'Local integration controls; verify the solution with tighter tolerances. The axial fraction sets reactor segments.');
        }
        notice(form, 'One homogeneous vapor or liquid reaction phase, selected in the reaction set.');
      } else {
        notice(form, cstrModes.includes('adiabatic') ? 'Single mixed outlet. Isothermal operation uses inlet temperature; adiabatic operation calculates outlet temperature.' : 'Single mixed vapor outlet. Isothermal operation uses inlet temperature; set it through the feed or an upstream heater.');
        if (!globalThis.auraBrowserMigration || globalThis.auraBrowserMigration.capabilities.kinetics?.cstrNumericalControls) {
          const advanced = node('details'); advanced.append(node('summary', '', 'Advanced'));
          for (const [key, label, fallback] of [['steadyStateTolerance', 'Steady-state tolerance', 1e-5], ['maximumIterations', 'Iteration limit', 1000], ['initialTimeSteps', 'Initial time-step count', 10]]) {
            if (key === 'initialTimeSteps' && globalThis.auraBrowserMigration?.capabilities.kinetics?.cstrInitialTimeStepsUsed === false) continue;
            const input = field(advanced, label, key, spec[key], '', { min: key === 'steadyStateTolerance' ? Number.MIN_VALUE : 1 });
            input.required = false; input.placeholder = 'Default: ' + fallback;
            if (key !== 'steadyStateTolerance') { input.step = '1'; input.max = 2147483647; }
          }
          notice(advanced, 'Leave blank to use native defaults. These controls govern steady-state iteration, not an implicit ODE solver.');
          form.append(advanced);
        }
      }
      if (isPfr) notice(form, 'Isothermal operation uses the inlet temperature. Imposed outlet temperature defines a segment temperature profile, not a heat-transfer model.');
    } else if (item.type === 'conversion_reactor') {
      section(form, 'Single conversion reaction · Isothermal gas phase');
      reactionEditor = createReactionEditor(form, spec.reaction, state.project.compounds, compoundCatalog, { DEFAULT_REACTION, validateReaction });
      field(form, 'Base reactant conversion', 'conversionPercent', spec.conversionPercent, '%', { min: 0, max: 100 });
      quantityField(form, 'Pressure drop', 'pressureDropPa', spec.pressureDropPa, 'pressure', { min: 0 });
      notice(form, 'The base reactant defines the specified conversion. Insufficient co-reactants fail validation. Conversion is an input, not a kinetic or equilibrium prediction.');
      notice(form, 'Requires Peng–Robinson. Temperature stays at the inlet value; the engine calculates heat duty. Connect all ports. Older projects without a reaction use the overall methane steam reaction.');
    } else if (item.type === 'solids_separator') {
      field(form, 'Solid recovery to wet solids', 'solidRecoveryPercent', spec.solidRecoveryPercent, '%', { min: 0, max: 100 });
      field(form, 'Liquid recovery to fluid outlet', 'liquidRecoveryPercent', spec.liquidRecoveryPercent, '%', { min: 0, max: 100 });
      notice(form, 'Pre-existing suspended calcite particles only. The wet solids outlet also contains retained liquid. No dissolution or precipitation equilibrium.');
    } else if (item.type === 'splitter') {
      section(form, 'Splitter specifications');
      field(form, 'Outlet 1 fraction', 'splitPercent', spec.splitFraction * 100, '%', { min: 0, max: 100 });
      notice(form, 'Outlet 2 receives the remaining fraction. Both outlets retain the inlet composition and state. Either outlet may receive all flow.');
    } else if (item.type === 'recycle') {
      section(form, 'Recycle initial estimate');
      notice(form, 'Initial estimates start the iteration. The complete flowsheet determines the final recycle conditions.', true);
      const initial = spec.initial ?? {};
      quantityField(form, 'Initial temperature', 'temperatureK', initial.temperatureK, 'temperature', { min: .001 });
      quantityField(form, 'Initial pressure · Absolute', 'pressurePa', initial.pressurePa, 'pressure', { min: .001 });
      feedEditor = createFeedEditor(form, initial, state.project.compounds, compoundCatalog);
      section(form, 'Convergence · SI units');
      const iterations = field(form, 'Maximum iterations', 'maximumIterations', spec.maximumIterations, '', { min: 1 }); iterations.step = '1';
      field(form, 'Temperature tolerance', 'temperatureToleranceK', spec.temperatureToleranceK, 'K', { min: Number.MIN_VALUE });
      field(form, 'Pressure tolerance', 'pressureTolerancePa', spec.pressureTolerancePa, 'Pa', { min: Number.MIN_VALUE });
      field(form, 'Mass flow tolerance', 'massFlowToleranceKgPerS', spec.massFlowToleranceKgPerS, 'kg/s', { min: Number.MIN_VALUE });
      notice(form, 'Successive substitution without acceleration. Reference cases converged in 22 and 55 iterations and passed native file reopening. Every loop must pass through a recycle unit.');
    } else if (item.type === 'mixer') { notice(form, 'Connect both inlets. Outlet pressure is the lower inlet pressure; mixed temperature follows the enthalpy balance.'); }
    else if (item.type === 'flash') { notice(form, 'Vapor–liquid separation at the inlet state. Set temperature or heat duty upstream and connect both outlets.'); }
    else if (item.type === 'three_phase_separator') {
      selectField(form, 'Mode', 'mode', [['equilibrium', 'Inlet equilibrium'], ['temperature-pressure', 'Temperature and pressure']], spec.mode);
      const thermal = node('div'), draw = () => {
        thermal.replaceChildren();
        if (form.elements.mode.value === 'temperature-pressure') {
          quantityField(thermal, 'Temperature', 'temperatureK', spec.temperatureK ?? 298.15, 'temperature', { min: .001 });
          quantityField(thermal, 'Absolute pressure', 'pressurePa', spec.pressurePa ?? 101325, 'pressure', { min: .001 });
        }
      };
      form.elements.mode.addEventListener('change', draw); draw(); form.append(thermal);
      notice(form, 'Connect vapor and both liquid outlets, including absent phases. Specified temperature and pressure calculate the external duty; liquid slots are identified by composition.');
    }
    else { notice(form, 'The upstream flowsheet determines product conditions. Connect the inlet and run.'); }
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); const values = new FormData(form), project = clone(state.project), unit = project.units.find((value) => value.id === item.id), previousSpec = unit.spec; unit.tag = values.get('tag').trim();
      const si = (name) => form.elements.namedItem(name).readSI();
      if (unit.type === 'feed') { const feed = feedEditor.read(); if (!feed) return; unit.spec = { temperatureK: si('temperatureK'), pressurePa: si('pressurePa'), ...feed }; }
      if (unit.type === 'heater') unit.spec = { mode: values.get('mode'), pressureDropPa: si('pressureDropPa'), ...(values.get('mode') === 'heat_duty' ? { heatDutyW: si('heatDutyW') } : { outletTemperatureK: si('outletTemperatureK') }) };
      if (unit.type === 'pump') unit.spec = { mode: values.get('mode'), efficiencyPercent: +values.get('efficiencyPercent'), ...(values.get('mode') === 'pressure_increase' ? { pressureIncreasePa: si('pressureIncreasePa') } : { outletPressurePa: si('outletPressurePa') }) };
      if (unit.type === 'compressor' || unit.type === 'expander') unit.spec = { outletPressurePa: si('outletPressurePa'), efficiencyPercent: +values.get('efficiencyPercent') };
      if (unit.type === 'valve') unit.spec = { mode: values.get('mode'), ...(values.get('mode') === 'pressure_drop' ? { pressureDropPa: si('pressureDropPa') } : { outletPressurePa: si('outletPressurePa') }) };
      if (unit.type === 'heat_exchanger') unit.spec = { mode: values.get('mode'),
        ...(previousSpec.flowDirection !== undefined || values.get('flowDirection') !== 'counter-current' ? { flowDirection: values.get('flowDirection') } : {}),
        ...(values.get('mode') === 'heat_duty' ? { heatDutyW: si('heatDutyW') } : {}),
        ...(['hot_outlet_temperature', 'area'].includes(values.get('mode')) ? { hotOutletTemperatureK: si('hotOutletTemperatureK') } : {}),
        ...(['ua', 'area'].includes(values.get('mode')) ? { overallCoefficientWPerM2K: +values.get('overallCoefficientWPerM2K') } : {}),
        ...(values.get('mode') === 'ua' ? { areaM2: +values.get('areaM2') } : {}),
        hotPressureDropPa: si('hotPressureDropPa'), coldPressureDropPa: si('coldPressureDropPa') };
      if (unit.type === 'distillation_column') unit.spec = { stageCount: +values.get('stageCount'), feedStage: +values.get('feedStage'), refluxRatio: +values.get('refluxRatio'), bottomsMolarFlowMolPerS: si('bottomsMolarFlowMolPerS'), topPressurePa: si('topPressurePa'), pressureDropPa: si('pressureDropPa'), maximumIterations: +values.get('maximumIterations'), solvingMethod: values.get('solvingMethod') ?? 'bubble-point' };
      if (unit.type === 'distillation_column') {
        if (globalThis.auraBrowserCapabilities?.columnProfileReuse) {
          const checked = form.elements.reuseConvergedProfile.checked;
          if (checked || previousSpec.reuseConvergedProfile !== undefined) unit.spec.reuseConvergedProfile = checked;
        } else if (previousSpec.reuseConvergedProfile !== undefined) unit.spec.reuseConvergedProfile = previousSpec.reuseConvergedProfile;
      }
      if (unit.type === 'absorption_column') unit.spec = { ...previousSpec, mode: values.get('mode'), stageCount: +values.get('stageCount'),
        feedStages: Object.fromEntries([...values].filter(([key]) => key.startsWith('feed-stage:')).map(([key, value]) => [key.slice(11), +value])),
        topPressurePa: si('topPressurePa'), pressureDropPa: si('pressureDropPa'), maximumIterations: +values.get('maximumIterations'), solvingMethod: 'naphtali-sandholm' };
      if (unit.type === 'absorption_column') {
        if (unit.spec.mode === 'liquid-liquid') {
          try { unit.spec.initialEstimates = JSON.parse(values.get('initialEstimates')); }
          catch { toast('Enter valid stage initial estimates JSON.'); return; }
        } else delete unit.spec.initialEstimates;
      }
      if (unit.type === 'three_phase_separator') unit.spec = { mode: values.get('mode'), ...(previousSpec.phaseCount !== undefined ? { phaseCount: previousSpec.phaseCount } : {}), ...(values.get('mode') === 'temperature-pressure' ? { temperatureK: si('temperatureK'), pressurePa: si('pressurePa') } : {}) };
      if (unit.type === 'conversion_reactor') {
        const reaction = reactionEditor.read(); if (!reaction) return;
        unit.spec = { mode: 'isothermal', conversionPercent: +values.get('conversionPercent'), pressureDropPa: si('pressureDropPa'), reaction };
      }
      if (unit.type === 'splitter') unit.spec = { splitFraction: +values.get('splitPercent') / 100 };
      if (unit.type === 'pfr') {
        unit.spec = { reactionSetId: values.get('reactionSetId'), mode: values.get('mode'), volumeM3: +values.get('volumeM3'), pressureDropPa: si('pressureDropPa'), volumeStepFraction: +values.get('volumeStepFraction'), solver: values.get('solver'),
          ...(values.get('mode') === 'outlet-temperature' ? { outletTemperatureK: si('outletTemperatureK') } : {}) };
        for (const key of ['odeAbsoluteTolerance', 'odeRelativeTolerance']) if (values.get(key)) unit.spec[key] = +values.get(key);
      }
      if (unit.type === 'cstr') {
        const previous = unit.spec;
        unit.spec = { reactionSetId: values.get('reactionSetId'), mode: values.get('mode'), volumeM3: +values.get('volumeM3'), pressureDropPa: si('pressureDropPa') };
        for (const key of ['steadyStateTolerance', 'maximumIterations', 'initialTimeSteps']) {
          if (values.get(key)) unit.spec[key] = +values.get(key);
          else if (!values.has(key) && previous[key] !== undefined) unit.spec[key] = previous[key];
        }
      }
      if (['pfr', 'cstr'].includes(unit.type) && values.has('catalystMassKg')) {
        unit.spec.catalystMassKg = +values.get('catalystMassKg');
        unit.spec.catalystDataSource = values.get('catalystDataSource').trim();
        if (unit.type === 'pfr') unit.spec.catalystVoidFraction = +values.get('catalystVoidFraction');
      }
      if (['equilibrium_reactor', 'gibbs_reactor'].includes(unit.type)) {
        const selected = values.getAll('reactiveCompounds'), previous = unit.spec.reactiveCompounds ?? [];
        unit.spec = { mode: values.get('mode'), pressureDropPa: si('pressureDropPa'),
        ...(values.get('mode') === 'outlet-temperature' ? { outletTemperatureK: si('outletTemperatureK') } : {}),
        ...(unit.type === 'equilibrium_reactor' ? { reactionSetId: values.get('reactionSetId') } : {
          reactiveCompounds: [...previous.filter(id => selected.includes(id)), ...selected.filter(id => !previous.includes(id))], phase: values.get('phase') }) };
      }
      if (unit.type === 'solids_separator') unit.spec = { solidRecoveryPercent: +values.get('solidRecoveryPercent'), liquidRecoveryPercent: +values.get('liquidRecoveryPercent') };
      if (unit.type === 'recycle') {
        const initial = feedEditor.read(); if (!initial) return;
        unit.spec = { initial: { temperatureK: si('temperatureK'), pressurePa: si('pressurePa'), ...initial }, maximumIterations: +values.get('maximumIterations'), temperatureToleranceK: +values.get('temperatureToleranceK'), pressureTolerancePa: +values.get('pressureTolerancePa'), massFlowToleranceKgPerS: +values.get('massFlowToleranceKgPerS') };
      }
      if (Object.keys(previousSpec).some((key) => JSON.stringify(previousSpec[key]) !== JSON.stringify(unit.spec[key]))) unit.provenance = 'User input'; await save(project, 'Specifications saved');
    });
    actions(form, true); inspectorGroup(panel, 'Specifications', true).append(form);
    const portsStart = panel.children.length;
    section(panel, 'Connections');
    for (const port of visiblePorts(item, state.project.streams)) { const stream = state.project.streams.find((value) => [value.source, value.target].some((end) => end.unitId === item.id && end.port === port.name)); pair(panel, port.label, stream?.tag || 'Not connected'); }
    const portNodes = [...panel.children].slice(portsStart); inspectorGroup(panel, 'Connections').append(...portNodes);
    const result = ['calculated', 'zero-flow'].includes(unitStatus(state, item).code) ? state.run.report.result.units[item.id] : null;
    if (result) {
      const resultsStart = panel.children.length;
      if (Number.isFinite(result.heatDutyKW)) quantityPair(panel, 'Heat duty', watts(result.heatDutyKW), 'power');
      if (item.type === 'equilibrium_reactor' && result.reactions?.length) {
        const residuals = result.reactions.map(reaction => Math.abs(reaction.lnQ - reaction.lnK));
        if (residuals.every(Number.isFinite)) pair(panel, 'Maximum |ln Q − ln K|', Math.max(...residuals).toExponential(3));
      }
      if (item.type === 'conversion_reactor') {
        if (result.reaction) { pair(panel, 'Engine reaction readback', reactionEquation(result.reaction, compoundCatalog)); pair(panel, 'Base reactant readback', compoundLabel(result.reaction.baseCompound)); }
        pair(panel, 'Specified base conversion', `${format(result.conversionPercent)} %`); pair(panel, 'Actual base conversion', `${format(result.actualConversionPercent)} %`);
      }
      if (item.type === 'splitter') { pair(panel, 'Outlet 1 fraction', `${format(result.splitFraction * 100)} %`); pair(panel, 'Outlet 2 fraction', `${format(result.splitRatios[1] * 100)} %`); }
      if (item.type === 'recycle') renderRecycleReadback(panel, result, item.id);
      if (item.type === 'cstr' && result.convergence) renderCstrReadback(panel, result);
      if (item.type === 'solids_separator') {
        pair(panel, 'Solid recovery', `${format(result.solidRecoveryPercent)} %`);
        pair(panel, 'Liquid recovery', `${format(result.liquidRecoveryPercent)} %`);
      }
      if (['distillation_column', 'absorption_column'].includes(item.type)) {
        if (item.type === 'distillation_column') {
          quantityPair(panel, 'Condenser duty · heat removed', watts(result.condenserDutyKW), 'power');
          quantityPair(panel, 'Reboiler duty · heat added', watts(result.reboilerDutyKW), 'power');
        }
        pair(panel, 'Iterations', `${result.iterationsTaken} / ${result.maximumIterations}`);
        const extraction = result.phase2 === 'liquid';
        const compositionColumns = state.project.compounds.flatMap((compound) => [`x₁ ${compoundLabel(compound)}`, `${extraction ? 'x₂' : 'y'} ${compoundLabel(compound)}`]);
        const stageTable = table(['Stage', `T / ${displayUnits.temperature}`, `P / ${displayUnits.pressure}`, 'Liquid 1 / mol/s', `${extraction ? 'Liquid 2' : 'Vapor'} / mol/s`, ...compositionColumns]);
        for (const stage of result.stages) {
          const row = node('tr');
          const composition = state.project.compounds.flatMap((compound) => [stage.liquidMoleFractions[compound], stage.vaporMoleFractions[compound]]);
          for (const value of [stage.stage, displayValue(stage.temperatureK, 'temperature'), displayValue(stage.pressurePa, 'pressure'), stage.liquidMolarFlowMolPerS, stage.vaporMolarFlowMolPerS, ...composition]) row.append(node('td', '', format(value, 4)));
          stageTable.body.append(row);
        }
        const stagePanel = inspectorGroup(panel, 'Stage results');
        stagePanel.classList.add('column-stage-results'); stagePanel.append(stageTable.table);
        if (result.stageResiduals?.length) {
          const residualTable = table(['Stage', 'Component / mol/s', 'Energy / kW', 'Relative fugacity', 'Fugacity / Pa']);
          const maximum = values => Math.max(...values.map(Math.abs));
          for (const stage of result.stageResiduals) {
            const row = node('tr');
            for (const value of [stage.stage, maximum(stage.componentMoleResidualsMolPerS), stage.energyResidualKW,
              maximum(stage.fugacityRelativeResiduals), maximum(stage.fugacityAbsoluteResidualsPa)]) row.append(node('td', '', Number.isFinite(value) ? value.toExponential(3) : '—'));
            residualTable.body.append(row);
          }
          inspectorGroup(panel, 'Stage residuals').append(residualTable.table);
          if (item.type === 'absorption_column') notice(panel, 'Native solver convergence and material checks passed. Phase accuracy requires reviewing these raw residuals, especially trace components.');
        }
      }
      if (item.type === 'pump') {
        quantityPair(panel, 'Shaft power', watts(result.powerKW), 'power');
        quantityPair(panel, 'Outlet pressure · Absolute', result.outletPressurePa, 'pressure');
        quantityPair(panel, 'Pressure increase', result.pressureIncreasePa, 'pressure');
        pair(panel, 'Adiabatic efficiency', `${format(result.efficiencyPercent)} %`);
        const outlet = state.project.streams.find((stream) => stream.source.unitId === item.id && stream.source.port === 'out');
        quantityPair(panel, 'Outlet temperature', streamResult(outlet.id).temperatureK, 'temperature');
      }
      if (item.type === 'compressor' || item.type === 'expander') {
        quantityPair(panel, item.type === 'compressor' ? 'Shaft power · Consumption' : 'Shaft power · Generation', watts(result.powerKW), 'power');
        quantityPair(panel, 'Outlet pressure · Absolute', result.outletPressurePa, 'pressure');
        quantityPair(panel, 'Outlet temperature', result.outletTemperatureK, 'temperature');
        pair(panel, 'Isentropic efficiency', `${format(result.efficiencyPercent)} %`);
      }
      if (item.type === 'valve') {
        quantityPair(panel, 'Outlet pressure · Absolute', result.outletPressurePa, 'pressure');
        quantityPair(panel, 'Pressure drop', result.pressureDropPa, 'pressure');
        const outlet = state.project.streams.find((stream) => stream.source.unitId === item.id && stream.source.port === 'out');
        quantityPair(panel, 'Outlet temperature', streamResult(outlet.id).temperatureK, 'temperature');
      }
      if (item.type === 'heat_exchanger') {
        pair(panel, 'Flow direction', result.flowDirection === 'CoCurrent' ? 'Co-current' : 'Counter-current');
        pair(panel, 'Heat-transfer area', `${format(result.areaM2)} m²`);
        pair(panel, 'Overall heat-transfer coefficient', `${format(result.overallCoefficientWPerM2K)} W/(m²·K)`);
        pair(panel, 'LMTD', `${format(result.lmtdK)} K`);
        quantityPair(panel, 'Hot outlet temperature', result.hotOutletTemperatureK, 'temperature');
        quantityPair(panel, 'Cold outlet temperature', result.coldOutletTemperatureK, 'temperature');
        quantityPair(panel, 'Hot pressure drop', result.hotPressureDropPa, 'pressure');
        quantityPair(panel, 'Cold pressure drop', result.coldPressureDropPa, 'pressure');
      }
      const resultNodes = [...panel.children].slice(resultsStart);
      if (resultNodes.length) inspectorGroup(panel, 'Results', true).append(...resultNodes);
    }
    const diagnosticsStart = panel.children.length;
    const issues = state.issues.filter(issue => issue.unitId === item.id || issue.unitIds?.includes(item.id));
    for (const issue of issues) notice(panel, issue.message, true);
    const failed = state.run?.report?.checkState?.checks?.filter(check => check.status !== 'PASS' && check.name.startsWith(`${item.id}.`)) ?? [];
    for (const check of failed) notice(panel, check.name, true);
    if (state.run?.status === 'error') for (const issue of runDiagnostics().issues.filter(issue => !issue.check && issue.unitId === item.id)) {
      notice(panel, issue.message, true);
      if (issue.columnResiduals) {
        section(panel, 'Convergence details');
        for (const [label, value] of columnFailureRows(issue.columnResiduals)) pair(panel, label, value);
      }
    }
    if (item.type === 'recycle' && state.run?.status === 'error') {
      const diagnostic = state.run.report?.diagnosticReadback?.units?.[item.id];
      if (diagnostic) { section(panel, 'Recycle diagnostics · Unvalidated'); renderRecycleReadback(panel, diagnostic, item.id); }
    }
    if (item.type === 'cstr' && state.run?.status === 'error') {
      const diagnostic = state.run.report?.diagnosticReadback?.units?.[item.id];
      if (diagnostic?.convergence) { section(panel, 'CSTR diagnostics · Unvalidated'); renderCstrReadback(panel, diagnostic); }
    }
    if (typeof item.provenance === 'string') { section(panel, 'Specification source'); const source = node('p', 'inspector-subtitle', item.provenance); source.setAttribute('translate', 'no'); panel.append(source); }
    if (panel.children.length === diagnosticsStart) notice(panel, state.run?.status === 'completed' ? 'All checks for the current run passed.' : state.run?.status === 'cancelled' ? 'Run cancelled. No validated results were published.' : state.run?.status === 'error' ? 'See Checks for the failed run.' : 'Run the simulation to view diagnostics.');
    const diagnosticNodes = [...panel.children].slice(diagnosticsStart); inspectorGroup(panel, 'Diagnostics and sources', Boolean(issues.length || failed.length || state.run?.status === 'error')).append(...diagnosticNodes);
  } else {
    for (const [end, direction, labelText] of [['source', 'out', 'Upstream outlet'], ['target', 'in', 'Downstream inlet']]) {
      const label = node('label', 'field'), choice = node('select'); choice.name = end;
      label.append(node('span', '', labelText), choice); form.append(label);
      for (const unit of state.project.units) {
        const group = node('optgroup'); group.label = unit.tag;
        for (const port of TYPES[unit.type].ports.filter(port => port.direction === direction)) {
          const occupied = state.project.streams.some(stream => stream.id !== item.id && stream[end].unitId === unit.id && stream[end].port === port.name);
          const option = node('option', '', `${unit.tag} · ${port.label}${occupied ? ' (connected)' : ''}`);
          option.value = `${unit.id}:${port.name}`; option.disabled = occupied; group.append(option);
        }
        if (group.children.length) choice.append(group);
      }
      choice.value = `${item[end].unitId}:${item[end].port}`;
    }
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); const project = clone(state.project), values = new FormData(form);
      const stream = project.streams.find(stream => stream.id === item.id);
      stream.tag = values.get('tag').trim();
      for (const end of ['source', 'target']) {
        const [unitId, port] = values.get(end).split(':');
        if (stream[end].unitId !== unitId || stream[end].port !== port) { stream.waypoints = []; stream.provenance = 'User connection edit'; }
        stream[end] = { unitId, port };
      }
      await save(project, 'Stream connections and tag saved · Undo available');
    });
    actions(form, true); panel.append(form);
    const reset = node('button', '', 'Reset route'); reset.style.borderColor = '#d9e3ea'; reset.addEventListener('click', async () => { const project = clone(state.project); project.streams.find((stream) => stream.id === item.id).waypoints = []; await save(project); }); panel.append(reset);
    section(panel, 'Stream results'); const result = streamResult(item.id);
    if (result) {
      quantityPair(panel, 'Temperature', result.temperatureK, 'temperature'); quantityPair(panel, 'Absolute pressure', result.pressurePa, 'pressure'); quantityPair(panel, 'Mass flow', result.massFlowKgPerS, 'flow'); pair(panel, 'Specific enthalpy', `${format(result.enthalpyKJPerKg)} kJ/kg`);
      pair(panel, 'Total molar flow', `${format(result.molarFlowMolPerS == null ? null : result.molarFlowMolPerS * 3.6, 6)} kmol/h`);
      pair(panel, 'Vapor mole fraction', format(result.vaporMoleFraction, 6));
      if (state.project.propertyMethod === 'suspended-solids') {
        quantityPair(panel, 'Suspended solids', result.solidMassFlowKgPerS, 'flow');
        quantityPair(panel, 'Liquid', result.liquidMassFlowKgPerS, 'flow');
      }
      section(panel, 'Composition');
      const composition = table(['Compound', 'Mass fraction', 'Mole fraction']);
      for (const compound of state.project.compounds) {
        const row = node('tr'); row.append(node('td', '', compoundLabel(compound)), node('td', '', format(result.massFractions?.[compound], 6)), node('td', '', format(result.composition?.[compound]?.moleFraction, 6))); composition.body.append(row);
      }
      panel.append(composition.table);
      const liquids = state.run.report.result.thermo?.activityPoints?.filter(point => point.streamId === item.id) ?? [];
      if (liquids.length) {
        const phases = inspectorGroup(panel, 'Liquid phases'); phases.classList.add('liquid-phase-results');
        for (const point of liquids) {
          const label = `Liquid ${point.phaseId - 2}`; section(phases, label);
          pair(phases, 'Mole fraction', format(result[`liquid${point.phaseId - 2}MoleFraction`], 6));
          const properties = table(['Compound', 'Mole fraction', 'Activity coefficient γ']);
          for (const compound of state.project.compounds) {
            const row = node('tr'); row.append(node('td', '', compoundLabel(compound)), node('td', '', format(point.moleFractions[compound], 6)), node('td', '', format(point.activityCoefficients[compound], 6))); properties.body.append(row);
          }
          phases.append(properties.table);
        }
      }
      if (result.massFlowKgPerS <= 1e-12) notice(panel, 'This stream has zero flow; composition is undefined.');
    } else notice(panel, running() ? 'Results will appear here when the run finishes.' : 'Run the flowsheet to view stream results. Rerun after changing physical specifications.');
    if (state.run?.status === 'error') for (const issue of runDiagnostics().issues.filter(issue => !issue.check && issue.streamId === item.id))
      notice(panel, issue.message, true);
  }
  updateControls();
}
function runDiagnostics() {
  const report = state.run?.report;
  const errors = report?.executionState?.solver?.errors ?? [];
  return buildRunDiagnostics(state.project, { report,
    errors: errors.length ? errors : report?.executionState?.message ? [report.executionState.message] : [],
    units: report?.diagnosticReadback?.units ?? report?.result?.units ?? {}, checks: report?.checkState?.checks ?? [] });
}
function renderCstrReadback(panel, result) {
  const residual = value => Number.isFinite(value) ? value.toExponential(3) : '—';
  const { convergence } = result;
  if (convergence.solver) pair(panel, 'Solver', convergence.solver === 'scaled steady Newton with feasible backtracking' ? 'Newton' : convergence.solver);
  pair(panel, 'Iterations', `${convergence.iterations} / ${result.maximumIterations}`);
  if (Number.isFinite(convergence.backtracks)) pair(panel, 'Backtracks', String(convergence.backtracks));
  pair(panel, 'Species residual', `${residual(convergence.speciesResidualMolPerS)} mol/s`);
  pair(panel, 'Energy residual', `${residual(convergence.energyResidualKW)} kW`);
  pair(panel, 'Effective physical tolerance', residual(convergence.physicalTolerance));
}

function renderRecycleReadback(panel, result, unitId) {
  const raw = (value) => Number.isFinite(value) ? String(value) : '—';
  const normalized = runDiagnostics().recycle.find(item => item.unitId === unitId)?.normalizedResiduals;
  pair(panel, 'Convergence', result.converged === true ? 'Converged' : result.converged === false ? 'Not converged' : 'Not recorded');
  pair(panel, 'Iterations taken', raw(result.iterationsTaken));
  pair(panel, 'Iteration count', raw(result.iterationCount));
  pair(panel, 'Maximum iterations', raw(result.maximumIterations));
  pair(panel, 'Method', result.accelerationMethod === 'None' ? 'Successive substitution · No acceleration' : result.accelerationMethod || 'Not recorded');
  for (const [key, label, unit] of [['temperatureK', 'Temperature', 'K'], ['pressurePa', 'Pressure', 'Pa'], ['massFlowKgPerS', 'Mass flow', 'kg/s']]) {
    pair(panel, `${label} residual`, `${raw(result.residuals?.[key])} ${unit}`);
    pair(panel, `${label} tolerance`, `${raw(result.tolerances?.[key])} ${unit}`);
    pair(panel, `${label} residual / tolerance`, raw(normalized?.[key]));
  }
}
function renderPropertyReferences(parent, selectedCompounds) {
  const comparisons = propertyReferences.comparisons.filter(item => selectedCompounds.has(item.conditions.compound));
  if (!comparisons.length) return;
  const details = node('details'); details.append(node('summary', '', 'Native property reference comparisons'));
  notice(details, 'Stored native .NET results, not the current flowsheet or browser engine. Project error targets screen individual points; these comparisons do not establish experimental accuracy.');
  notice(details, 'Project targets: bubble temperature 1 K; vapor mole fraction 0.02; density 1%; vaporization enthalpy 5%. Conflicted conditions and physical failures are excluded.');
  const acceptanceLabels = { WITHIN_TARGET: 'Within project target', OUTSIDE_TARGET: 'Outside project target', REFERENCE_CONSISTENCY_ONLY: 'Reference formula only', EXCLUDED_CONDITION_CONFLICT: 'Condition conflict', EXCLUDED_PHYSICAL_FAILURE: 'Physical check failed', NO_TARGET: 'No project target', NO_PREDICTION: 'No prediction' };
  const propertyLabels = { enthalpyOfVaporization: 'Enthalpy of vaporization', density: 'Density', saturationPressure: 'Saturation pressure', isobaricEnthalpyDifference: 'Isobaric enthalpy difference' };
  const phases = { liquid: 'Liquid', vapor: 'Vapor', 'vapor-liquid-coexistence': 'Vapor–liquid coexistence', 'saturated-liquid-and-vapor': 'Liquid and vapor at native vapor pressure' };
  const numeric = value => Number.isFinite(value) ? Number(value.toPrecision(8)).toString() : '—';
  for (const compound of new Set(comparisons.map(item => item.conditions.compound))) {
    details.append(node('strong', '', compound));
    const rows = comparisons.filter(item => item.conditions.compound === compound);
    const source = propertyReferences.sources.find(item => item.id === rows[0].sourceId);
    const experimental = source.kind === 'experimental-compilation';
    notice(details, experimental ? 'NIST compilation of calorimetric measurements; original tables were not independently checked. Alcohol predictions use native vapor pressure plus Peng–Robinson phase enthalpies, not a fugacity-based saturation calculation.' : 'IAPWS-IF97 reference-formulation values, not measured data. Predictions use native SteamTables; agreement with the same formulation is not experimental validation.');
    const link = node('a', '', experimental ? 'NIST source and measurement records' : 'IAPWS-IF97 source and verification tables');
    link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; details.append(link);
    const result = table(['Temperature / K', 'Pressure / Pa', 'Property / Unit', 'Native prediction', 'Reference', 'Relative error / %', 'Project target']);
    for (const item of rows) {
      const conditions = item.conditions, row = node('tr');
      const temperature = conditions.temperatureK === undefined ? `${numeric(conditions.fromTemperatureK)} → ${numeric(conditions.toTemperatureK)}` : numeric(conditions.temperatureK);
      const property = node('td'); property.append(node('span', '', propertyLabels[item.property]), node('span', '', ` / ${item.unit}`), node('br'), node('small', '', phases[conditions.phase]));
      row.append(node('td', '', temperature), node('td', '', numeric(conditions.pressurePa)), property, node('td', '', numeric(item.nativePrediction)), node('td', '', numeric(item.reference)), node('td', '', numeric(item.relativeErrorPercent)), node('td', '', acceptanceLabels[assessPropertyReference(item).status]));
      result.body.append(row);
    }
    const scroll = node('div', 'column-stage-results'); scroll.append(result.table); details.append(scroll);
  }
  parent.append(details);
}
function renderMixturePropertyReferences(parent, selectedCompounds) {
  const groups = propertyReferences.mixtureReferenceGroups.filter(group => group.compounds.every(id => selectedCompounds.has(id)));
  if (!groups.length) return;
  const details = node('details'); details.append(node('summary', '', 'Measured mixture comparisons'));
  notice(details, 'Stored native NRTL results, not the current flowsheet or browser engine. Raw pressure conflicts require original-table review; these errors do not certify accuracy.');
  const labels = { bubbleTemperature: 'Bubble temperature', vaporMethanolMoleFraction: 'Methanol vapor mole fraction', liquidDensity: 'Liquid density' };
  const numeric = value => Number(value.toPrecision(6)).toString(), range = values => values[0] === values[1] ? numeric(values[0]) : `${numeric(values[0])} → ${numeric(values[1])}`;
  for (const compounds of new Set(groups.map(group => group.compounds.join(' / ')))) {
    details.append(node('strong', '', compounds));
    const rows = groups.filter(group => group.compounds.join(' / ') === compounds);
    for (const sourceId of new Set(rows.map(row => row.sourceId))) {
      const source = propertyReferences.mixtureReferenceSources.find(item => item.id === sourceId), link = node('a', '', 'NIST ThermoML measurement records');
      link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; details.append(link);
    }
    const result = table(['Property / Unit', 'Measured points', 'Temperature / K', 'Pressure / Pa', 'Mean absolute error', 'Maximum absolute error', 'Condition conflicts', 'Within project target', 'Outside project target']);
    for (const item of rows) {
      const row = node('tr'), property = node('td'); property.append(node('span', '', labels[item.property]), node('span', '', ` / ${item.unit}`));
      const points = mixturePropertyReferences.comparisons.filter(point => point.property === item.property && point.sourceId === item.sourceId && point.compounds.join(' / ') === item.compounds.join(' / '));
      const counts = summarizePropertyAcceptance(points).counts;
      row.append(property, node('td', '', String(item.points)), node('td', '', range(item.temperatureRangeK)), node('td', '', range(item.pressureRangePa)),
        node('td', '', numeric(item.meanAbsoluteError)), node('td', '', numeric(item.maximumAbsoluteError)), node('td', '', `${item.conditionIssueCount} / ${item.points}`), node('td', '', String(counts.WITHIN_TARGET ?? 0)), node('td', '', String(counts.OUTSIDE_TARGET ?? 0)));
      result.body.append(row);
    }
    const scroll = node('div', 'column-stage-results'); scroll.append(result.table); details.append(scroll);
  }
  const download = node('a', '', 'Download comparison records'); download.href = './mixture-property-references.json'; download.download = 'aura-mixture-property-references.json'; details.append(download);
  parent.append(details);
}
function renderPredictivePropertyReferences(parent, selectedCompounds, data = predictivePropertyReferences) {
  const reconciled = data !== predictivePropertyReferences;
  const rows = data.comparisons.filter(row => row.compounds.every(id => selectedCompounds.has(id)));
  if (!rows.length) return;
  const details = node('details'); details.append(node('summary', '', reconciled ? 'Additional experimental comparisons' : 'Predictive mixture reference comparisons'));
  notice(details, reconciled
    ? 'Recorded native predictions, with source conditions and failed checks retained. Activity excess enthalpy and actual Lee–Kesler stream enthalpy are separate predictions. These records do not qualify the current browser engine or untested mixtures.'
    : 'Stored native NRTL and Original UNIFAC predictions at 101.3 kPa. Point targets do not qualify the current browser engine. Failed phase-equilibrium points are retained and excluded from acceptance.');
  if (reconciled) notice(details, 'Official XML and JSON agree; original paper tables and overlap with historical parameter fitting have not been independently checked. Earlier source-condition conflicts remain excluded.');
  for (const source of data.sources ?? [data.source]) {
    const link = node('a', '', 'NIST ThermoML measurement records'); link.href = source.url.replace(/\.json$/, '.html');
    link.target = '_blank'; link.rel = 'noopener noreferrer'; details.append(link, node('span', '', ` · ${source.doi}`));
  }
  const result = table(['Method', 'Compounds', 'Property / Unit', 'Measured points', 'Mean absolute error', 'Maximum absolute error', 'Within project target', 'Outside project target', 'Physical exclusions']);
  for (const group of groupPropertyReferences(rows)) {
    const row = node('tr'), numeric = value => Number(value.toPrecision(6)).toString();
    const method = group.propertyMethod.replace(/^unifac/, 'Original UNIFAC').replace(/^nrtl/, 'NRTL');
    const labels = { bubbleTemperature: 'Bubble temperature / K', vaporMoleFraction: 'Vapor mole fraction / mol/mol',
      excessMolarEnthalpy: 'Excess molar enthalpy / kJ/mol', liquidDensity: 'Liquid density / kg/m³' };
    row.append(node('td', '', method), node('td', '', group.compounds.join(' / ')), node('td', '', labels[group.property]),
      node('td', '', String(group.points)), node('td', '', numeric(group.meanAbsoluteError)), node('td', '', numeric(group.maximumAbsoluteError)),
      node('td', '', String(group.counts.WITHIN_TARGET ?? 0)), node('td', '', String(group.counts.OUTSIDE_TARGET ?? 0)),
      node('td', '', String(group.counts.EXCLUDED_PHYSICAL_FAILURE ?? 0)));
    result.body.append(row);
  }
  const scroll = node('div', 'column-stage-results'); scroll.append(result.table); details.append(scroll);
  const download = node('a', '', reconciled ? 'Download additional comparison records' : 'Download predictive comparison records');
  download.href = reconciled ? './reconciled-property-references.json' : './predictive-mixture-property-references.json';
  download.download = reconciled ? 'aura-reconciled-property-references.json' : 'aura-predictive-property-references.json'; details.append(download);
  parent.append(details);
}
function renderProjectInspector(panel) {
  $('#inspector-title').setAttribute('translate', 'yes'); $('#inspector-title').textContent = 'Project settings'; $('#inspector-kind').textContent = 'PROJECT';
  if (issueHighlight) {
    section(panel, 'Loop located'); notice(panel, issueHighlight.message, true);
    notice(panel, 'The highlighted loop requires a recycle unit. Highlighting does not modify the project or selection.');
  }
  panel.append(node('p', 'inspector-subtitle', 'All units share project compounds and thermodynamics. Search the native catalog and select compounds supported by this engine and property method.'));
  const thermoForm = node('form'), methodLabel = node('label', 'field'), method = node('select');
  method.setAttribute('aria-label', 'Compounds and thermodynamics'); methodLabel.append(node('span', '', 'Compounds and thermodynamics'), method);
  for (const option of thermoOptions) { const choice = node('option', '', option.label); choice.value = option.id; choice.disabled = option.available === false; method.append(choice); }
  method.value = state.project.propertyMethod; thermoForm.append(methodLabel);
  const choices = node('div'), preview = node('div', 'compounds-list'), profileNote = node('div'), readiness = node('details', 'property-readiness');
  let selectedCompounds;
  const sources = node('details');
  thermoForm.append(readiness, choices, preview, profileNote);
  notice(thermoForm, 'Existing units and streams are retained. Feed fractions are retained for matching compounds; new compounds start at zero. Review fractions after removing compounds.');
  const thermoActions = node('div', 'form-actions'), applyThermo = node('button', 'primary', 'Apply thermodynamics'); applyThermo.type = 'submit'; thermoActions.append(applyThermo); thermoForm.append(thermoActions);
  const previewCompounds = () => {
    preview.replaceChildren();
    const sameMethod = method.value === state.project.propertyMethod;
    const draft = { ...state.project, propertyMethod: method.value, compounds: [...selectedCompounds], thermo: sameMethod ? state.project.thermo : undefined };
    const profile = thermoOptions.find(option => option.id === method.value);
    const scope = { propertyMethods: thermoOptions.filter(option => option.available !== false).map(option => option.id), compounds: profile.availableCompounds ?? profile.compounds };
    const propertyState = inspectPropertyReadiness(draft, scope);
    const title = { blocked: 'Action required', review: 'Review assumptions', available: 'Data available' }[propertyState.status];
    readiness.dataset.status = propertyState.status;
    readiness.replaceChildren(node('summary', '', `Property readiness · ${title}`));
    for (const check of propertyState.checks) {
      const row = node('div', 'readiness-row'); row.dataset.status = check.status;
      row.append(node('strong', '', check.label), node('p', '', check.message)); readiness.append(row);
    }
    sources.replaceChildren(node('summary', '', 'Selected compound data'));
    for (const compound of selectedCompounds) preview.append(node('span', 'compound-chip', compoundLabel(compound)));
    for (const id of selectedCompounds) {
      const data = compoundMetadata[id];
      const consistency = getReactionDataConsistency(id);
      if (data) sources.append(node('p', 'inspector-subtitle', `${id}: ${data.source}; CAS ${data.cas || 'not supplied'}. Tc ${data.criticalTemperatureK} K; Pc ${data.criticalPressurePa} Pa. ${data.applicability}`));
      if (data) {
        if (method.value === 'original-unifac') {
          pair(sources, 'Original UNIFAC groups', Object.entries(data.originalUnifac.groups).map(([group, count]) => `${group} × ${count}`).join(', ') || 'Unavailable');
          pair(sources, 'Group parameter source', data.originalUnifac.source);
        }
        pair(sources, 'Reaction data consistency', consistency.status);
        if (!consistency.reactionElementConsistencyQualified) notice(sources, `${id}: ${consistency.issues.map(issue => issue.code).join(', ')}. Reaction use requires consistent formula, elements and molecular weight.`, true);
        pair(sources, 'Standard formation enthalpy · 298.15 K', Number.isFinite(data.formationEnthalpyKJPerKg) ? `${format(data.formationEnthalpyKJPerKg, 6)} kJ/kg · ${data.formationEnthalpyStatus}` : 'Unavailable');
        pair(sources, 'Standard formation Gibbs energy · 298.15 K', Number.isFinite(data.formationGibbsEnergyKJPerKg) ? `${format(data.formationGibbsEnergyKJPerKg, 6)} kJ/kg · ${data.formationGibbsEnergyStatus}` : 'Unavailable');
        if ([data.formationEnthalpyStatus, data.formationGibbsEnergyStatus].includes('zero-unqualified')) notice(sources, 'A recorded zero has no qualified thermochemical reference. It cannot establish reaction energy or equilibrium accuracy.');
        if ([data.formationEnthalpyStatus, data.formationGibbsEnergyStatus].includes('missing')) notice(sources, 'Missing formation data prevents the corresponding reaction energy or Gibbs equilibrium checks.');
      }
      for (const limitation of data?.modelLimitations ?? []) notice(sources, limitation);
    }
    renderPropertyReferences(sources, selectedCompounds);
    renderMixturePropertyReferences(sources, selectedCompounds);
    renderPredictivePropertyReferences(sources, selectedCompounds);
    renderPredictivePropertyReferences(sources, selectedCompounds, reconciledPropertyReferences);
    const pairs = method.value !== state.project.propertyMethod || !state.project.thermo ? []
      : method.value === 'peng-robinson' ? state.project.thermo.prPairs ?? [] : method.value === 'nrtl' ? nrtlPairs(state.project.thermo) : [];
    const data = inspectMixtureData(method.value, [...selectedCompounds], pairs);
    if (['nrtl', 'original-unifac', 'peng-robinson'].includes(method.value)) {
      const mixture = node('details'); mixture.append(node('summary', '', 'Mixture data'));
      pair(mixture, 'Parameter completeness', data.ok ? 'Complete' : 'Missing data');
      notice(mixture, data.scope);
      for (const item of data.pairs ?? []) {
        if (method.value === 'peng-robinson') {
          const record = node('details'); record.append(node('summary', '', `${item.compounds.join(' / ')} · kij = ${item.kij}`));
          pair(record, 'Parameter source', item.source);
          if (item.nativeStatus === 'default-zero') notice(record, 'No fitted pair record. This calculation uses the native zero interaction assumption.');
          if (item.asymmetric) { pair(record, 'Reverse kij', String(item.reverseKij)); notice(record, 'Directional native coefficients differ. This pair requires a reviewed correlation; parameter completeness is not established.'); }
          if (item.conflictingCoefficients) notice(record, 'Native source records contain different coefficients. Review the original conditions before selecting a value.');
          pair(record, 'Temperature validity', item.temperatureValidityK ? `${item.temperatureValidityK.join(' – ')} K` : 'Not recorded');
          if (item.parameterOrigin === 'user-declared') notice(record, 'Symmetric user override; the temperature range is a declaration, not experimental validation.');
          for (const source of item.sourceRecords) notice(record, `Row ${source.row} · kij = ${source.kij} · ${source.comment}`);
          mixture.append(record);
        } else notice(mixture, `${item.compounds.join(' / ')}: ${item.complete ? 'Complete' : item.automaticRecordAvailable ? 'Native record available after Apply' : item.nativeStatus === 'conflicting-native-records' ? 'Choose a source record explicitly' : 'Missing parameters'}. ${item.source}`);
      }
      for (const issue of data.issues ?? []) notice(mixture, issue.message, true);
      sources.append(mixture);
    }
    if (!selectedCompounds.size) preview.append(node('span', 'empty-compounds', 'Select at least one compound.'));
    applyThermo.dataset.emptySelection = String(selectedCompounds.size === 0); applyThermo.disabled = selectedCompounds.size === 0 || applyThermo.dataset.unavailable === 'true' || busy || running();
  };
  const drawProfile = () => {
    const profile = thermoOptions.find((option) => option.id === method.value);
    applyThermo.dataset.unavailable = String(profile.available === false);
    selectedCompounds = new Set(profile.id === state.project.propertyMethod ? state.project.compounds : profile.compounds);
    choices.replaceChildren(); profileNote.replaceChildren();
    if (profile.availableCompounds) {
      const search = node('input'); search.type = 'search'; search.placeholder = 'Search name, formula or CAS'; search.setAttribute('aria-label', 'Search compounds');
      search.addEventListener('keydown', (event) => { if (event.key === 'Enter') event.preventDefault(); });
      const list = node('div', 'compound-choices'), count = node('small', 'inspector-subtitle');
      const available = new Set(profile.availableCompounds);
      const drawList = () => {
        list.replaceChildren(); const query = search.value.trim().toLowerCase();
        const matches = compoundCatalog.filter(compound => {
          const data = compoundMetadata[compound.id];
          return `${compound.id} ${compound.label} ${compound.formula} ${data?.cas ?? ''} ${data?.source ?? ''}`.toLowerCase().includes(query);
        }).sort((a, b) => Number(available.has(b.id)) - Number(available.has(a.id)));
        count.textContent = `${matches.length} records · Showing ${Math.min(matches.length, 50)}. Refine the search for more.`;
        for (const compound of matches.slice(0, 50)) {
          const id = compound.id, data = compoundMetadata[id];
          const label = node('label', 'compound-choice'), checkbox = node('input'); checkbox.type = 'checkbox'; checkbox.value = id; checkbox.checked = selectedCompounds.has(id);
          checkbox.dataset.unavailable = String(!available.has(id)); checkbox.disabled = !available.has(id);
          checkbox.addEventListener('change', () => { if (checkbox.checked) selectedCompounds.add(id); else selectedCompounds.delete(id); previewCompounds(); });
          const text = node('span', '', compound.label || 'Unnamed native record');
          text.append(node('small', '', `${compound.formula} · CAS ${data?.cas || 'not supplied'} · ${data?.source ?? 'Native catalog'}`));
          if (!available.has(id)) text.append(node('small', '', data?.prIssues?.length && profile.id === 'peng-robinson' ? data.prIssues.join(', ').replaceAll('-', ' ') : 'Unavailable for this engine / property method.'));
          label.append(checkbox, text); list.append(label);
        }
        if (!list.children.length) list.append(node('p', 'inspector-subtitle', 'No matching compounds.'));
      };
      search.addEventListener('input', drawList); drawList(); choices.append(search, count, list);
    }
    if (profile.description) notice(profileNote, profile.description);
    if (profile.id === 'peng-robinson') notice(profileNote, 'Catalog presence does not establish experimental accuracy. Inspect mixture interaction parameters after running; absent fitted data may use native defaults.');
    profileNote.append(sources);
    previewCompounds();
  };
  method.addEventListener('change', drawProfile); drawProfile();
  thermoForm.addEventListener('submit', async (event) => {
    event.preventDefault(); if (!selectedCompounds.size) return;
    await mutate('/api/v3/thermo', { propertyMethod: method.value, compounds: [...selectedCompounds], expectedRevision: state.revision }, 'Thermodynamics updated. Review all feed compositions.');
  }); panel.append(thermoForm);
  section(panel, 'Project and parameters');
  const form = node('form'); field(form, 'Project name', 'name', state.project.name, null, { text: true, maxLength: 200 });
  const editorThermo = state.project.propertyMethod === 'nrtl' ? state.project.thermo ?? createNrtlThermo(state.project.compounds) : null;
  const editedPairs = editorThermo ? clone(nrtlPairs(editorThermo)) : [];
  const editedPrPairs = clone(state.project.thermo?.prPairs ?? []);
  if (state.project.propertyMethod === 'nrtl') {
    section(form, 'NRTL parameters');
    const choice = node('select'), fields = node('div');
    for (const [index, pair] of editedPairs.entries()) {
      const option = node('option', '', `${pair.compound1} → ${pair.compound2}`); option.value = index; choice.append(option);
    }
    choice.setAttribute('aria-label', 'NRTL parameter pair'); form.append(choice, fields);
    const drawPair = () => {
      fields.replaceChildren(); const pair = editedPairs[+choice.value]; if (!pair) return;
      for (const key of NRTL_FIELDS) {
        const input = field(fields, key, key, pair[key]);
        input.addEventListener('input', () => { pair[key] = input.value === '' ? null : +input.value; pair.source = 'User input'; source.value = pair.source; });
      }
      const source = field(fields, 'Parameter source', 'nrtlSource', pair.source ?? editorThermo.source, null, { text: true, maxLength: 500 });
      source.addEventListener('input', () => { pair.source = source.value; });
      if (editorThermo.nrtlPairs && globalThis.auraBrowserCapabilities?.nrtlTemperatureRanges) {
        const label = node('label', 'compound-choice'), enabled = node('input'); enabled.type = 'checkbox'; enabled.checked = pair.temperatureRangeK !== undefined;
        label.append(enabled, node('span', '', 'Declare source temperature range')); fields.append(label);
        const limits = node('div'), range = [...(pair.temperatureRangeK ?? [null, null])];
        for (const [index, text] of ['Minimum temperature / K', 'Maximum temperature / K'].entries()) {
          const input = field(limits, text, `nrtlTemperature${index}`, range[index]);
          input.addEventListener('input', () => { range[index] = input.value === '' ? null : +input.value; pair.temperatureRangeK = [...range]; });
        }
        fields.append(limits);
        const showRange = () => {
          limits.hidden = !enabled.checked;
          for (const input of limits.querySelectorAll('input')) { input.disabled = !enabled.checked; input.required = enabled.checked; input.dataset.unavailable = String(!enabled.checked); }
          if (enabled.checked) pair.temperatureRangeK = [...range]; else delete pair.temperatureRangeK;
        };
        enabled.addEventListener('change', showRange); showRange();
        notice(fields, 'Optional range from the parameter source; no range is inferred from native records. Results outside a declared range are refused.');
      }
      const native = inspectNrtlPair(pair.compound1, pair.compound2);
      if (native) {
        const details = node('details'); details.append(node('summary', '', 'Native parameter sources'));
        details.append(node('p', 'inspector-subtitle', native.status === 'consistent' ? 'Consistent source records' : 'Conflicting source records — choose explicitly'));
        for (const record of native.records) {
          details.append(node('p', 'inspector-subtitle', `${record.parameter.source || record.sourceAnnotation?.label || ''} · ${record.sourceRows.map(row => `${row.resource}:${row.line}`).join(', ')}`));
          const button = node('button', 'secondary', `Use source record ${record.recordId}`); button.type = 'button';
          button.addEventListener('click', () => { editedPairs[+choice.value] = nrtlInputRecord(selectNrtlPair(pair.compound1, pair.compound2, { recordId: record.recordId }).record); drawPair(); });
          details.append(button);
        }
        details.append(node('p', 'inspector-subtitle', 'Reference records; edited coefficients may differ. Numerical agreement does not establish experimental accuracy.'));
        fields.append(details);
      }
    };
    const fill = node('button', 'secondary', 'Fill missing native pairs'); fill.type = 'button';
    fill.addEventListener('click', () => { editedPairs.splice(0, editedPairs.length, ...fillMissingNrtlPairs(editedPairs)); drawPair(); });
    form.append(fill); notice(form, 'Only empty correlations are filled. Partial user fits and conflicting records require explicit source selection. Apply saves this draft.');
    choice.addEventListener('change', drawPair); drawPair();
    notice(form, 'A: cal/mol · B: cal/(mol K) · C: cal/(mol K²) · alpha: dimensionless. Compound order belongs to these coefficients.');
  }
  if (state.project.propertyMethod === 'peng-robinson') {
    if (globalThis.auraBrowserCapabilities?.prParameterOverrides && state.project.compounds.length > 1) {
      const details = node('details'); details.append(node('summary', '', 'PR interaction overrides'));
      const choice = node('select'), fields = node('div'); choice.setAttribute('aria-label', 'PR parameter pair');
      const pairs = state.project.compounds.flatMap((first, index) => state.project.compounds.slice(index + 1).map(second => [first, second]));
      const key = (first, second) => JSON.stringify([first, second].sort());
      for (const [index, pair] of pairs.entries()) { const option = node('option', '', pair.join(' ↔ ')); option.value = index; choice.append(option); }
      const drawPair = () => {
        fields.replaceChildren(); const [compound1, compound2] = pairs[+choice.value];
        const existing = editedPrPairs.find(pair => key(pair.compound1, pair.compound2) === key(compound1, compound2));
        const label = node('label', 'compound-choice'), enabled = node('input'); enabled.type = 'checkbox'; enabled.checked = !!existing;
        label.append(enabled, node('span', '', 'Use a sourced symmetric override')); fields.append(label);
        enabled.addEventListener('change', () => {
          if (enabled.checked) editedPrPairs.push({ compound1, compound2, kij: null, source: '', temperatureRangeK: [null, null] });
          else editedPrPairs.splice(editedPrPairs.indexOf(existing), 1);
          drawPair();
        });
        if (!existing) return;
        const coefficient = field(fields, 'kij · dimensionless', 'prKij', existing.kij);
        coefficient.addEventListener('input', () => { existing.kij = coefficient.value === '' ? null : +coefficient.value; });
        const source = field(fields, 'Parameter source', 'prSource', existing.source, null, { text: true, maxLength: 500 });
        source.addEventListener('input', () => { existing.source = source.value; });
        for (const [index, label] of ['Minimum temperature / K', 'Maximum temperature / K'].entries()) {
          const input = field(fields, label, `prTemperature${index}`, existing.temperatureRangeK[index]);
          input.addEventListener('input', () => { existing.temperatureRangeK[index] = input.value === '' ? null : +input.value; });
        }
      };
      choice.addEventListener('change', drawPair); details.append(choice, fields); drawPair();
      notice(details, 'Enter one complete source record and its applicable temperature range. This constant replaces both native directions; it does not estimate missing data or define temperature dependence. Apply saves the draft.');
      form.append(details);
    }
    const interactions = state.run?.status === 'completed' ? state.run.report.result.thermo.binaryInteractions : null;
    if (interactions) {
      const details = node('details', 'binary-parameters'), list = node('div', 'binary-parameter-list');
      details.append(node('summary', '', 'Binary parameters used'));
      for (const interaction of interactions) {
        const row = node('div', 'binary-parameter');
        row.append(node('strong', '', `${compoundLabel(interaction.compound1)} ↔ ${compoundLabel(interaction.compound2)}`), node('span', '', `kij = ${interaction.kij}`), node('small', '', `Source: ${interaction.source}`)); list.append(row);
      }
      if (!interactions.length) list.append(node('p', 'inspector-subtitle', 'No binary parameter pairs in this result.'));
      details.append(list); form.append(details);
    } else notice(form, 'Run to view the parameters used.');
  }
  actions(form, false);
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); const values = new FormData(form), project = clone(state.project); project.name = values.get('name').trim();
    if (project.propertyMethod === 'nrtl') {
      project.thermo = clone(editorThermo);
      if (project.thermo.nrtlPairs) project.thermo.nrtlPairs = editedPairs;
      else { const { source, ...pair } = editedPairs[0]; project.thermo.nrtl = pair; project.thermo.source = source; }
    }
    if (project.propertyMethod === 'peng-robinson' && globalThis.auraBrowserCapabilities?.prParameterOverrides) {
      if (editedPrPairs.length) project.thermo = { prPairs: editedPrPairs };
      else delete project.thermo;
    }
    await save(project, 'Project settings saved');
  }); panel.append(form);
  const pipe = inspectorGroup(panel, 'Pipe rating'); pipe.id = 'pipe-rating';
  pipeRating = mountPipeRating(pipe);
  const kinetics = inspectorGroup(panel, 'Reactions and sets'); kinetics.id = 'kinetics-editor';
  createKineticsEditor(kinetics, state.project, compoundCatalog, async values => {
    const project = clone(state.project); Object.assign(project, values);
    await save(project, 'Reactions and sets saved');
  }, { phases: globalThis.auraBrowserMigration?.capabilities.kinetics?.reactionPhases ?? (globalThis.auraBrowserMigration ? ['vapor'] : ['vapor', 'liquid']),
    equilibriumPhases: globalThis.auraBrowserMigration?.capabilities.equilibriumPhases ?? (globalThis.auraBrowserMigration ? ['vapor'] : ['vapor', 'liquid']),
    equilibrium: !globalThis.auraBrowserMigration || (globalThis.auraBrowserMigration.capabilities.reactionTypes ?? ['kinetic']).includes('equilibrium'),
    rateExpressions: (globalThis.auraBrowserMigration?.capabilities.reactionTypes ?? []).includes('kinetic-expression'),
    catalystMassExpressions: (globalThis.auraBrowserMigration?.capabilities.reactionTypes ?? []).includes('catalytic-expression') });
  section(panel, 'Display units');
  for (const [dimension, text] of [['temperature', 'Temperature'], ['pressure', 'Pressure'], ['flow', 'Mass flow'], ['power', 'Power / Heat duty']]) {
    const label = node('label', 'field'); label.append(node('span', '', text)); const choice = node('select');
    choice.setAttribute('aria-label', `${text} display units`);
    for (const unit of Object.keys(unitOptions[dimension])) { const option = node('option', '', unit); option.value = unit; choice.append(option); }
    choice.value = displayUnits[dimension]; choice.addEventListener('change', () => changeDisplayUnit(dimension, choice.value)); label.append(choice); panel.append(label);
  }
  notice(panel, 'Display units do not change specifications. Project data is stored in SI units.');
  section(panel, 'Modeling tips'); notice(panel, 'Connect an outlet to a downstream inlet, one stream per port. Each loop requires a recycle unit. Conversion reactors accept gas-phase stoichiometry, a base reactant and specified conversion.');
}
function renderSavedProjects() {
  const list = $('#saved-projects'); list.replaceChildren();
  if (!savedProjects.length) list.append(node('p', 'library-description', 'No saved projects. Name this flowsheet and save it.'));
  for (const project of savedProjects) {
    const button = node('button', `saved-project${project.id === savedProjectId ? ' selected' : ''}`);
    button.setAttribute('aria-pressed', String(project.id === savedProjectId));
    button.append(node('strong', '', project.name), node('small', '', `${project.unitCount} units · ${project.streamCount} streams · ${new Date(project.updatedAt).toLocaleString('en-US')}`));
    button.addEventListener('click', () => { savedProjectId = project.id; $('#saved-project-name').value = project.name; $('#project-library-status').textContent = ''; renderSavedProjects(); }); list.append(button);
  }
  $('#update-saved-project').disabled = !savedProjectId; $('#open-saved-project').disabled = !savedProjectId;
}
async function saveLibraryProject(update) {
  const input = $('#saved-project-name');
  if (!input.reportValidity()) return;
  const buttons = [...$('#project-library').querySelectorAll('button')]; buttons.forEach((button) => button.disabled = true);
  try {
    const result = await request('/api/v3/projects/save', { name: input.value.trim(), ...(update ? { id: savedProjectId } : {}) });
    savedProjects = result.projects; savedProjectId = result.saved.id;
    $('#project-library-status').textContent = `Saved “${result.saved.name}”`;
  } catch (error) { $('#project-library-status').textContent = error.message; }
  finally { buttons.forEach((button) => button.disabled = false); renderSavedProjects(); }
}
async function deleteSelected() {
  if(nickelStudio && selection?.kind==='unit')return toast('Select a stream to disconnect or reassign its destination.');
  if (!selection || busy || running()) return;
  const project = clone(state.project);
  if (selection.kind === 'unit') { project.units = project.units.filter((unit) => !selectedUnits.has(unit.id)); project.streams = project.streams.filter((stream) => !selectedUnits.has(stream.source.unitId) && !selectedUnits.has(stream.target.unitId)); }
  else project.streams = project.streams.filter((stream) => stream.id !== selection.id);
  await save(project, 'Deleted · Undo available');
}
function table(headers) { const result = node('table', 'data-table'), head = node('thead'), row = node('tr'), body = node('tbody'); for (const label of headers) row.append(node('th', '', label)); head.append(row); result.append(head, body); return { table: result, body }; }
function streamTableData() {
  const basis = compositionBasis === 'mass' ? 'Mass fraction' : 'Mole fraction';
  const headers = ['Stream', `Temperature / ${displayUnits.temperature}`, `Absolute pressure / ${displayUnits.pressure}`, `Mass flow / ${displayUnits.flow}`, 'Total molar flow / kmol/h', 'Vapor mole fraction', 'Specific enthalpy / kJ/kg', ...state.project.compounds.map((compound) => `${compoundLabel(compound)} / ${basis}`)];
  const rows = state.project.streams.map((stream) => {
    const result = streamResult(stream.id);
    const molarFlow = result?.molarFlowMolPerS == null ? undefined : result.molarFlowMolPerS * 3.6;
    return [stream.tag, format(displayValue(result?.temperatureK, 'temperature'), 2), format(displayValue(result?.pressurePa, 'pressure'), 3), format(displayValue(result?.massFlowKgPerS, 'flow'), 5), format(molarFlow, 5), format(result?.vaporMoleFraction, 5), format(result?.enthalpyKJPerKg, 2), ...state.project.compounds.map((compound) => format(compositionBasis === 'mass' ? result?.massFractions?.[compound] : result?.composition?.[compound]?.moleFraction, 5))];
  });
  return { headers, rows };
}
function exportStreamTable() {
  const { headers, rows } = streamTableData();
  const csv = '\uFEFF' + [headers, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), link = node('a');
  link.href = url; link.download = `aura-streams-${compositionBasis}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function checkDescription(check, unit, stream) {
  const key = unit ? check.name.slice(unit.id.length + 1) : stream ? check.name.slice(stream.id.length + 1) : check.name;
  if (unit?.type === 'pump' && key === 'inlet.liquid') return `${unit.tag}: Pump inlet contains vapor; this pump model requires liquid`;
  if (unit?.type === 'compressor' || unit?.type === 'expander') {
    if (key === 'inlet.gas') return `${unit.tag}: Gas inlet required. Check inlet temperature, pressure and vapor fraction`;
    if (key === 'pressure.direction') return `${unit.tag}: Outlet pressure must be ${unit.type === 'compressor' ? 'above' : 'below'} inlet pressure`;
    if (key === 'power.positive') return `${unit.tag}: Shaft power does not satisfy ${unit.type === 'compressor' ? 'power consumption' : 'power generation'} being positive`;
  }
  if (unit?.type === 'recycle') {
    const field = key.split('.').at(-1), quantity = { temperatureK: 'Temperature', pressurePa: 'Pressure', massFlowKgPerS: 'Mass flow' }[field];
    if (key.startsWith('initial.')) return `${unit.tag}: Recycle initial estimate readback differs from input`;
    if (key.endsWith('.converged')) return `${unit.tag}: Recycle not converged. Review initial estimates and iteration settings`;
    if (key.includes('.residual.')) return `${unit.tag}: ${quantity} residual exceeds its tolerance`;
    if (key.includes('.tolerance.')) return `${unit.tag}: ${quantity} tolerance readback differs from input`;
    if (key.endsWith('.iterations') || key.endsWith('.maximumIterations')) return `${unit.tag}: Iteration count exceeds the specified limit`;
  }
  if (unit?.type === 'conversion_reactor') {
    let message;
    if (key === 'inlet.vapor') message = 'Reactor requires a gas inlet. Check temperature and pressure';
    else if (key.endsWith('.mode')) message = 'Reactor mode differs from the specified isothermal mode';
    else if (key.endsWith('.actualConversion')) message = 'Actual base reactant conversion differs from the specified value';
    else if (key.endsWith('.stoichiometry.nonnegative')) message = 'Specified conversion cannot satisfy stoichiometry. Review feed composition and conversion';
    else if (key.endsWith('.stoichiometry')) message = 'Outlet component flows failed reaction stoichiometry checks';
    else if (key.endsWith('.formation.available')) message = 'Standard formation enthalpy required for the reaction energy balance is missing';
    else if (key === 'energy.formationCorrected') message = 'Formation-corrected reaction energy balance failed';
    else if (key.endsWith('.element.balance')) message = 'Reactor elemental balance failed';
    if (message) return `${unit.tag}: ${message}`;
  }
  if (stream && key === 'reactor.temperature') return `${stream.tag}: Outlet temperature differs from the isothermal reaction specification`;
  if (stream && key === 'reactor.pressure') return `${stream.tag}: Outlet pressure differs from the reactor pressure drop specification`;
  return check.name;
}
function focusModelIssue(issue) {
  if (issue.unitIds?.length && issue.streamIds?.length) {
    select(null); pendingPort = null;
    issueHighlight = { unitIds: new Set(issue.unitIds), streamIds: new Set(issue.streamIds), message: issue.message };
    render(); openPanel('inspector');
    const points = [...state.project.units.filter((unit) => issueHighlight.unitIds.has(unit.id)), ...issue.streamIds.flatMap((id) => routes.get(id))];
    fitPoints(points);
    $('#status-message').textContent = issue.message;
    $('#selection-status').textContent = `Loop located · ${issue.unitIds.length} units / ${issue.streamIds.length} streams`;
    return;
  }
  if (issue.unitId) select('unit', issue.unitId);
  else if (issue.streamId) select('stream', issue.streamId);
  else select(null);
  const pathKey = issue.path.split('.spec.')[1] ?? issue.path.split('.').at(-1);
  const key = pathKey.startsWith('initial.') ? pathKey.slice('initial.'.length) : pathKey === 'initial' ? 'temperatureK' : pathKey;
  const name = key.startsWith('massFractions.') ? `fraction_${key.slice('massFractions.'.length)}` : key;
  const fields = [...$('#inspector-content').querySelectorAll('input, select')];
  const input = key === 'massFractions' ? fields.find(field => field.name.startsWith('fraction_')) : key === 'reaction' || key === 'reaction.stoichiometry' ? fields.find(field => field.name.startsWith('reaction.stoichiometry.')) : fields.find(field => field.name === name);
  if (input) { input.closest('details')?.setAttribute('open', ''); input.scrollIntoView({ block: 'nearest' }); input.focus({ preventScroll: true }); }
}
function focusRunCheck(check, unit, stream) {
  if (unit?.type === 'recycle') {
    const key = check.name.slice(unit.id.length + 1), field = key.split('.').at(-1);
    let input;
    if (key.startsWith('initial.')) input = `initial.${state.project.compounds.includes(field) ? `massFractions.${field}` : field}`;
    else if (key.includes('.tolerance.') || key.includes('.residual.')) input = { temperatureK: 'temperatureToleranceK', pressurePa: 'pressureTolerancePa', massFlowKgPerS: 'massFlowToleranceKgPerS' }[field];
    else if (['maximumIterations', 'iterations', 'converged'].includes(field)) input = 'maximumIterations';
    if (input) { focusModelIssue({ unitId: unit.id, path: `units.spec.${input}` }); return; }
  }
  select(unit ? 'unit' : 'stream', (unit || stream).id);
}
function renderDock() {
  const content = $('#dock-content'); content.replaceChildren();
  for (const key of ['streams', 'issues', 'units', 'balance']) $(`#tab-${key}`).classList.toggle('active', dock === key);
  if(nickelStudio)return nickelStudio.dock(content,dock,state,focusNickel);
  if (dock === 'balance') { renderBalance(content); return; }
  if (dock === 'issues') {
    if (!state.issues.length) content.append(node('div', 'dock-empty', state.run?.status === 'completed' ? `Model and calculation validated · ${state.run.report.checkState.checks.length} checks` : 'Model structure and specifications passed.'));
    for (const issue of state.issues) { const button = node('button', 'issue-item'); button.append(node('span', 'issue-marker', '●')); const text = node('span', '', issue.message); text.append(node('small', 'issue-path', issue.path)); button.append(text); button.addEventListener('click', () => focusModelIssue(issue)); content.append(button); }
    if (state.run?.status === 'error') {
      const report = state.run.report;
      const diagnostics = runDiagnostics();
      if (diagnostics.failure) {
        const classification = node('div', 'issue-item');
        classification.append(node('strong', '', diagnostics.failure.label), node('small', 'issue-path', diagnostics.failure.nextStep));
        content.append(classification);
      }
      if (report.executionState?.message && !diagnostics.issues.some(issue => issue.message === report.executionState.message))
        content.append(node('div', 'issue-item', report.executionState.message));
      for (const issue of diagnostics.issues.filter(issue => !issue.check)) {
        const item = node(issue.unitId || issue.streamId ? 'button' : 'div', 'issue-item', issue.message);
        if (issue.unitId || issue.streamId) item.addEventListener('click', () => select(issue.unitId ? 'unit' : 'stream', issue.unitId ?? issue.streamId));
        content.append(item);
      }
      for (const check of report.checkState?.checks.filter((item) => item.status !== 'PASS') || []) {
        const unit = state.project.units.find((item) => check.name.startsWith(`${item.id}.`));
        const stream = state.project.streams.find((item) => check.name.startsWith(`${item.id}.`));
        const label = checkDescription(check, unit, stream);
        const issue = node(unit || stream ? 'button' : 'div', 'issue-item'), text = node('span', '', `${check.status} · ${label}`);
        if (unit || stream) issue.addEventListener('click', () => focusRunCheck(check, unit, stream));
        text.append(node('small', 'issue-path', `${check.name} · Actual ${JSON.stringify(check.actual)} · Expected ${JSON.stringify(check.expected)}`)); issue.append(node('span', 'issue-marker', '●'), text); content.append(issue);
      }
    }
    return;
  }
  if (dock === 'units') {
    const grid = table(['Unit', 'Type', 'Status', `Heat duty / ${displayUnits.power}`, `Shaft power / ${displayUnits.power}`]);
    for (const unit of state.project.units) {
      const status = unitStatus(state, unit), result = ['calculated', 'zero-flow'].includes(status.code) ? state.run.report.result.units[unit.id] : null;
      const row = node('tr', selection?.id === unit.id ? 'selected' : ''); row.dataset.select = unit.id;
      const statusCell = node('td'); statusCell.append(statusBadge(status));
      row.append(node('td', 'table-tag', unit.tag), node('td', '', TYPES[unit.type].label), statusCell, node('td', '', format(displayValue(watts(result?.heatDutyKW), 'power'))), node('td', '', format(displayValue(watts(result?.powerKW), 'power'))));
      row.addEventListener('click', () => select('unit', unit.id)); grid.body.append(row);
    }
    content.append(grid.table); return;
  }
  const controls = node('div', 'stream-table-controls'), basisLabel = node('label'), basis = node('select');
  basis.setAttribute('aria-label', 'Stream table composition basis'); basis.title = 'Changes the table and CSV only; feed specifications use mass fractions';
  for (const [value, label] of [['mass', 'Mass fraction'], ['mole', 'Mole fraction']]) { const option = node('option', '', label); option.value = value; basis.append(option); }
  basis.value = compositionBasis; basis.addEventListener('change', () => { compositionBasis = basis.value; renderDock(); });
  basisLabel.append(node('span', '', 'Composition basis'), basis); controls.append(basisLabel);
  const exportButton = node('button', '', 'Export streams CSV'); exportButton.disabled = !(state.run?.status === 'completed' && state.run.report?.result); exportButton.addEventListener('click', exportStreamTable); controls.append(exportButton); content.append(controls);
  if (!state.project.streams.length) { content.append(node('div', 'dock-empty', 'Connect units to list streams here. Run to see temperature, pressure and flow.')); return; }
  const data = streamTableData(), grid = table(data.headers);
  for (const [index, stream] of state.project.streams.entries()) {
    const row = node('tr', selection?.id === stream.id ? 'selected' : ''); row.dataset.select = stream.id;
    for (const [column, value] of data.rows[index].entries()) row.append(node('td', column === 0 ? 'table-tag' : '', value));
    row.addEventListener('click', () => select('stream', stream.id)); grid.body.append(row);
  }
  content.append(grid.table);
}

canvas.addEventListener('pointerdown', (event) => {
  if (!state || event.button !== 0) return;
  canvas.focus({ preventScroll: true });
  const point = world(event), port = event.target.closest('[data-port]'), segment = event.target.closest('[data-segment]'), unitElement = event.target.closest('.equipment'), streamElement = event.target.closest('.stream');
  if (port) { connectPort(port.dataset.unit, port.dataset.port); event.preventDefault(); return; }
  const grip = event.target.closest('[data-resize]');
  if (grip) {
    if (busy || running() || drag) return;
    const unit = state.project.units.find(u => u.id === grip.dataset.resize);
    if (!unit) return;
    drag = { kind: 'resize', id: unit.id, start: point, origin: clone(state.project), moved: false,
      x: unit.x, y: unit.y, initial: symbolScale(unit), radius: Math.hypot(point.x - unit.x, point.y - unit.y) };
  } else if (segment && !busy && !running()) {
    const points = clone(routes.get(segment.dataset.stream));
    drag = { kind: 'segment', id: segment.dataset.stream, index: segment.dataset.segment, points, origin: clone(state.project), moved: false, start: point };
  } else if (unitElement) {
    const id = unitElement.dataset.unit;
    if (event.shiftKey) { select('unit', id, true); event.preventDefault(); return; }
    if (!selectedUnits.has(id)) select('unit', id);
    if (busy || running()) return;
    drag = { kind: 'unit', ids: new Set(selectedUnits), start: point, origin: clone(state.project), moved: false };
  } else if (streamElement) { select('stream', streamElement.dataset.stream); return; }
  else {
    pendingPort = null; renderCanvas();
    if (boxSelect || event.shiftKey) {
      drag = { kind: 'box', start: point, end: point, existing: event.shiftKey ? new Set(selectedUnits) : new Set() };
      $('#gesture-layer').replaceChildren(svg('rect', { class: 'selection-marquee', x: point.x, y: point.y, width: 0, height: 0 }));
    } else { select(null); drag = { kind: 'pan', start: point, view: { ...view }, clientX: event.clientX, clientY: event.clientY }; }
  }
  drag.pointerId = event.pointerId;
  canvas.setPointerCapture(event.pointerId); event.preventDefault();
});
canvas.addEventListener('pointermove', (event) => {
  if (!state) return;
  const point = world(event);
  if (pendingPort && !drag) {
    const unit = state.project.units.find((item) => item.id === pendingPort.unitId), start = portPosition(unit, pendingPort.port);
    const stub = { x: start.x + start.dx * 30, y: start.y + start.dy * 30 };
    $('#gesture-layer').replaceChildren(svg('path', { class: 'connection-preview', d: pathData([start, stub, { x: point.x, y: stub.y }, point]) }));
  }
  if (!drag) return;
  if (drag.kind === 'box') {
    drag.end = point;
    $('#gesture-layer').replaceChildren(svg('rect', { class: 'selection-marquee', x: Math.min(drag.start.x, point.x), y: Math.min(drag.start.y, point.y), width: Math.abs(point.x - drag.start.x), height: Math.abs(point.y - drag.start.y) }));
    return;
  }
  if (drag.kind === 'pan') { const scale = drag.view.width / canvas.clientWidth; view.x = drag.view.x - (event.clientX - drag.clientX) * scale; view.y = drag.view.y - (event.clientY - drag.clientY) * scale; setView(); return; }
  if (Math.abs(point.x - drag.start.x) + Math.abs(point.y - drag.start.y) < 3 && !drag.moved) return;
  drag.moved = true;
  if (drag.kind === 'resize') {
    const dx = drag.start.x - drag.x, dy = drag.start.y - drag.y;
    const ratio = ((point.x - drag.x) * dx + (point.y - drag.y) * dy) / (drag.radius ** 2 || 1);
    state.project = withSymbolScale(drag.origin, drag.id, drag.initial * ratio);
  } else if (drag.kind === 'unit') {
    const dx = snap(point.x - drag.start.x), dy = snap(point.y - drag.start.y);
    state.project = nudgeUnits(drag.origin, drag.ids, dx, dy);
  } else {
    const points = clone(drag.points), stream = state.project.streams.find((item) => item.id === drag.id);
    if (drag.index === 'bend') {
      stream.waypoints = [{ x: snap(point.x), y: snap(point.y) }];
    } else if (drag.index === 'straight') {
      const a = points[0], b = points[1];
      if (a.y === b.y) {
        const y = snap(point.y), direction = Math.sign(b.x - a.x), startX = a.x + direction * 40, endX = b.x - direction * 40;
        stream.waypoints = [{ x: startX, y: a.y }, { x: startX, y }, { x: endX, y }, { x: endX, y: b.y }];
      } else {
        const x = snap(point.x), direction = Math.sign(b.y - a.y), startY = a.y + direction * 40, endY = b.y - direction * 40;
        stream.waypoints = [{ x: a.x, y: startY }, { x, y: startY }, { x, y: endY }, { x: b.x, y: endY }];
      }
    } else {
      const index = +drag.index, a = points[index], b = points[index + 1];
      if (a.x === b.x) { a.x = snap(point.x); b.x = a.x; } else { a.y = snap(point.y); b.y = a.y; }
      stream.waypoints = points.slice(1, -1).map(({ x, y }) => ({ x, y }));
    }
  }
  renderCanvas();
});
async function endDrag(event) {
  if (!drag) return;
  const ended = drag; drag = null;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  if (ended.kind === 'box') {
    clearIssueHighlight();
    const point = world(event), found = unitsInBox(state.project, { x1: ended.start.x, y1: ended.start.y, x2: point.x, y2: point.y });
    selectedUnits = new Set([...ended.existing, ...found]);
    selection = selectedUnits.size ? { kind: 'unit', id: [...selectedUnits].at(-1) } : null;
    $('#gesture-layer').replaceChildren(); render(); if (selection) openPanel('inspector'); return;
  }
  if (ended.kind !== 'pan' && ended.moved) {
    const project = clone(state.project); state.project = ended.origin;
    if (ended.kind === 'resize' && symbolScale(project.units.find(u => u.id === ended.id)) === ended.initial) { renderCanvas(); return; }
    await save(project);
  }
}
function cancelDrag() {
  const cancelled = drag; drag = null;
  if (cancelled?.origin) state.project = cancelled.origin;
  if (cancelled?.view) { view = cancelled.view; setView(); }
  if (cancelled && canvas.hasPointerCapture(cancelled.pointerId)) canvas.releasePointerCapture(cancelled.pointerId);
  renderCanvas(); $('#gesture-layer').replaceChildren();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', cancelDrag);
canvas.addEventListener('wheel', (event) => { event.preventDefault(); zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1, world(event)); }, { passive: false });
canvas.addEventListener('dragover', (event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; });
canvas.addEventListener('drop', (event) => { event.preventDefault(); const type = event.dataTransfer.getData('application/forma-unit'); if (TYPES[type]?.ports) addUnit(type, world(event)); });
$('#zoom-in').addEventListener('click', () => zoom(1 / 1.2)); $('#zoom-out').addEventListener('click', () => zoom(1.2)); $('#fit').addEventListener('click', fit);
$('#box-select').addEventListener('click', () => {
  boxSelect = !boxSelect; $('#box-select').setAttribute('aria-pressed', String(boxSelect)); $('#box-select').classList.toggle('active', boxSelect); canvas.classList.toggle('box-select-mode', boxSelect);
});
$('#toggle-labels').addEventListener('click', () => { showValues = !showValues; $('#toggle-labels').classList.toggle('active', showValues); renderCanvas(); });
function openKinetics() {
  select(null); openPanel('inspector');
  const editor = $('#kinetics-editor'); editor.closest('details').open = true; editor.scrollIntoView({ block: 'nearest' });
}
$('#project-properties').addEventListener('click', () => { select(null); openPanel('inspector'); });
$('#open-kinetics').addEventListener('click', openKinetics);
for (const panel of ['library', 'inspector']) {
  $(`#toggle-${panel}`).addEventListener('click', () => {
    if (panel === 'library' && !window.matchMedia('(max-width: 1000px)').matches) { $('.workspace').classList.toggle('library-closed'); return; }
    const visible = $('.workspace').classList.contains(`${panel}-open`);
    $('.workspace').classList.remove(`${panel}-open`); if (!visible) openPanel(panel);
  });
  $(`#close-${panel}`).addEventListener('click', () => { $('.workspace').classList.remove(`${panel}-open`); if (panel === 'library') $('.workspace').classList.add('library-closed'); });
}
for (const button of document.querySelectorAll('.command-menu button')) button.addEventListener('click', () => { button.closest('details').open = false; });
$('#undo').addEventListener('click', () => mutate('/api/v3/command', { type: 'undo' })); $('#redo').addEventListener('click', () => mutate('/api/v3/command', { type: 'redo' }));
$('#check').addEventListener('click', () => { dock = 'issues'; renderDock(); toast(state.issues.length ? `Resolve ${state.issues.length} model issues. Click an issue to locate its object.` : 'Model checks passed. Ready to run.'); });
$('#run').addEventListener('click', async () => { await mutate('/api/v3/run', {}); });
$('#cancel-run').addEventListener('click', async () => {
  $('#cancel-run').disabled = true;
  try { state = await request('/api/v3/run/cancel', { runId: state.task?.id ?? state.run.runId }); render(); schedulePoll(); }
  catch (error) { toast(error.message, true); state = await request('/api/v3/workspace'); render(); schedulePoll(); }
});
setupResultsExpansion($('#expand-results'), $('.results-dock'));
setupPanelResizing($('.workspace'));
$('#inspector-content').addEventListener('invalid', event => event.target.closest('details')?.setAttribute('open', ''), true);
for (const key of ['streams', 'issues', 'units', 'balance']) $(`#tab-${key}`).addEventListener('click', () => { dock = key; renderDock(); });
$('#load-template').addEventListener('click', async () => {
  const selectedTemplate=$('#template').value;
  if(['nickel-ASC','nickel-MVR'].includes(selectedTemplate)){
    const route=selectedTemplate.slice(7);
    if(state.project.route!==route){location.href='./simulator.html?nickel='+route;return;}
    if(!nickelStudio.confirmReset())return;
    selection=null;selectedUnits.clear();
    if(await save(structuredClone(nickelStudio.baselineReset()))){fit();$('#run').click()}return;
  }
  if(nickelStudio){location.href='./simulator.html?template='+encodeURIComponent(selectedTemplate);return;}
  selection = null; selectedUnits.clear(); await mutate('/api/v3/template', { template: $('#template').value }, 'Template loaded · Undo restores the previous flowsheet.'); fit(); });
$('#export').addEventListener('click', async () => {
  if (globalThis.auraRequest) {
    const project = await request('/api/v3/project/export'), url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }));
    const link = node('a'); link.href = url; link.download = nickelStudio ? 'AURA-NiSO4-'+state.project.route+'.json' : 'lunaV0.1-project.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else { const anchor = node('a'); anchor.href = '/api/v3/project/export'; anchor.download = 'aura-project.json'; anchor.click(); }
});
$('#export-flowsheet').addEventListener('click', () => exportFlowsheet(canvas, state.project.name));
$('#open-engineering-report').addEventListener('click', () => {
  if (!canBuildEngineeringReport()) { toast('Run and validate the current model first.', true); return; }
  try {
    engineeringReportHtml = buildEngineeringReport(state.project, state.run.report, serializeFlowsheetSvg(canvas, state.project.name));
    $('#engineering-report-preview').srcdoc = engineeringReportHtml;
    $('#engineering-report').showModal();
  } catch (error) { toast(error.message, true); }
});
$('#download-engineering-report').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([engineeringReportHtml], { type: 'text/html;charset=utf-8' })), link = node('a');
  link.href = url; link.download = 'aura-engineering-report.html'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('#close-engineering-report').addEventListener('click', () => $('#engineering-report').close());
$('#engineering-report').addEventListener('close', () => { $('#engineering-report-preview').srcdoc = ''; engineeringReportHtml = ''; });
$('#export-run-report').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state.run.report, null, 2)], { type: 'application/json' })), link = node('a');
  link.href = url; link.download = 'aura-run-report.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('#open-project-library').addEventListener('click', async () => {
  try {
    savedProjects = (await request('/api/v3/projects')).projects; savedProjectId = null;
    $('#saved-project-name').value = state.project.name; $('#project-library-status').textContent = '';
    renderSavedProjects(); $('#project-library').showModal();
  } catch (error) { toast(error.message, true); }
});
$('#close-project-library').addEventListener('click', () => $('#project-library').close());
$('#save-project-copy').addEventListener('click', () => saveLibraryProject(false));
$('#update-saved-project').addEventListener('click', () => saveLibraryProject(true));
$('#open-saved-project').addEventListener('click', async () => {
  selection = null; selectedUnits.clear();
  if (await mutate('/api/v3/projects/open', { id: savedProjectId, expectedRevision: state.revision }, 'Project opened · Undo restores the previous workspace.')) { $('#project-library').close(); fit(); }
});
$('#import').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try { const project = nickelStudio ? await nickelStudio.load(file) : JSON.parse(await file.text()); if(!project){event.target.value="";return} selection = null; selectedUnits.clear(); await mutate('/api/v3/project/import', project, 'Project imported · Undo restores the previous flowsheet.'); fit(); } catch (error) { toast(`Import failed: ${error.message}`, true); }
  event.target.value = '';
});
document.addEventListener('keydown', (event) => {
  if (!state || document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && drag) { event.preventDefault(); pendingPort = null; cancelDrag(); return; }
  if (event.target.matches('input, textarea, select') || event.target.isContentEditable) return;
  if (event.key === 'Escape') { pendingPort = null; cancelDrag(); return; }
  if (drag) return;
  const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (direction && selectedUnits.size && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault(); const distance = event.shiftKey ? 100 : 20; nudgeSelected(direction[0] * distance, direction[1] * distance); return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd' && selection?.kind === 'unit') { event.preventDefault(); duplicateSelected(); }
  if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'r') { event.preventDefault(); rotateSelected(); }
  if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteSelected(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); (event.shiftKey ? $('#redo') : $('#undo')).click(); }
});
const updateModelingGuide = nickelStudio ? null : setupModelingGuide({ getState: () => state,
  openProject: () => { select(null); openPanel('inspector'); },
  openEquipment: () => openPanel('library'),
  openChecks: () => { $('#tab-issues').click(); if ($('#expand-results').getAttribute('aria-expanded') !== 'true') $('#expand-results').click(); },
  openResults: () => { $('#tab-streams').click(); if ($('#expand-results').getAttribute('aria-expanded') !== 'true') $('#expand-results').click(); } });
if(!nickelStudio){
setupStudy({ request, getState: () => state, toast });
setupElectrolytes(request);
setupDesignSpec({ request, getState: () => state, mutate, toast });
setupRunHistory({ request, getState: () => state, mutate, toast,
  onRestore: () => { selection = null; selectedUnits.clear(); pendingPort = null; render(); fit(); } });
}
new ResizeObserver(() => { if (canvas.clientWidth > 0 && canvas.clientHeight > 0) { view.height = view.width * canvas.clientHeight / canvas.clientWidth; setView(); } }).observe(canvas);
setupLanguageToggle($('.appbar-right'), nickelStudio ? {storage:nickelStudio.language} : {});
renderPalette();
const updateAfterAI = async () => {
  state = await request('/api/v3/workspace'); pendingPort = null; selection = null; selectedUnits.clear(); clearIssueHighlight(); render(); schedulePoll();
};
if(!nickelStudio) setupWorkbenchAssistant({ request, onUpdate: updateAfterAI });
window.addEventListener('aura-workspace-update', () => updateAfterAI().catch(error => toast(error.message, true)));
try { const [workspace, thermo] = await Promise.all([request('/api/v3/workspace'), request('/api/v3/thermo-options')]); state = workspace; thermoOptions = thermo.options; compoundCatalog = thermo.catalog; compoundMetadata = thermo.metadata ?? {}; render(); fit(); schedulePoll(); }
catch (error) { $('#save-status').textContent = 'Connection failed'; $('#status-message').textContent = error.message; toast(error.message, true); }
