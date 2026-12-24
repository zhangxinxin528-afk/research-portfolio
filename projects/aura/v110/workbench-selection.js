import { TYPES } from './workbench-symbols.js?v=ni1';

function moveUnits(project, positions) {
  const result = structuredClone(project), deltas = new Map();
  for (const unit of result.units) {
    const position = positions.get(unit.id);
    if (!position) continue;
    deltas.set(unit.id, { x: position.x - unit.x, y: position.y - unit.y });
    unit.x = position.x; unit.y = position.y;
  }
  for (const stream of result.streams) {
    const source = deltas.get(stream.source.unitId) ?? { x: 0, y: 0 };
    const target = deltas.get(stream.target.unitId) ?? { x: 0, y: 0 };
    if (source.x === 0 && source.y === 0 && target.x === 0 && target.y === 0) continue;
    if (source.x === target.x && source.y === target.y) {
      if (stream.waypoints) stream.waypoints = stream.waypoints.map(({ x, y }) => ({ x: x + source.x, y: y + source.y }));
    } else stream.waypoints = [];
  }
  return result;
}

export function nudgeUnits(project, selectedIds, dx, dy) {
  const positions = new Map(project.units.filter(unit => selectedIds.has(unit.id))
    .map(unit => [unit.id, { x: unit.x + dx, y: unit.y + dy }]));
  return moveUnits(project, positions);
}

export function layoutUnits(project, selectedIds, operation) {
  const selected = project.units.filter(unit => selectedIds.has(unit.id));
  const positions = new Map();
  if (operation === 'distribute-x' || operation === 'distribute-y') {
    if (selected.length >= 3) {
      const axis = operation === 'distribute-x' ? 'x' : 'y';
      selected.sort((a, b) => a[axis] - b[axis]);
      const first = selected[0][axis], last = selected.at(-1)[axis];
      for (let i = 1; i < selected.length - 1; i++) {
        const unit = selected[i];
        positions.set(unit.id, { x: unit.x, y: unit.y, [axis]: first + (last - first) * i / (selected.length - 1) });
      }
    }
  } else if (selected.length >= 2) {
    const [axis, fraction] = {
      left: ['x', 0], 'center-x': ['x', 0.5], right: ['x', 1],
      top: ['y', 0], 'center-y': ['y', 0.5], bottom: ['y', 1],
    }[operation];
    const coordinates = selected.map(unit => unit[axis]);
    const first = Math.min(...coordinates), last = Math.max(...coordinates);
    for (const unit of selected) positions.set(unit.id, { x: unit.x, y: unit.y, [axis]: first + (last - first) * fraction });
  }
  return moveUnits(project, positions);
}

export function unitsInBox(project, { x1, y1, x2, y2 }) {
  const left = Math.min(x1, x2), right = Math.max(x1, x2);
  const top = Math.min(y1, y2), bottom = Math.max(y1, y2);
  return new Set(project.units.filter(unit => unit.x >= left && unit.x <= right && unit.y >= top && unit.y <= bottom)
    .map(unit => unit.id));
}

export function duplicateUnits(project, selectedIds) {
  const selected = project.units.filter((unit) => selectedIds.has(unit.id));
  const internal = project.streams.filter((stream) => selectedIds.has(stream.source.unitId) && selectedIds.has(stream.target.unitId));
  const result = structuredClone(project), mapping = new Map();
  let offset = 40;
  while (selected.some((unit) => project.units.some((other) => Math.abs(other.x - unit.x - offset) < 90 && Math.abs(other.y - unit.y - offset) < 110))) offset += 40;
  const id = (prefix) => { let i = 1; while ([...result.units, ...result.streams].some((item) => item.id === `${prefix}${i}`)) i++; return `${prefix}${i}`; };
  const tag = (prefix, collection) => { let i = 101; while (collection.some((item) => item.tag === `${prefix}-${i}`)) i++; return `${prefix}-${i}`; };
  for (const original of selected) {
    const unit = structuredClone(original); unit.id = id(unit.type); unit.tag = tag(TYPES[unit.type].prefix, result.units);
    unit.x += offset; unit.y += offset; mapping.set(original.id, unit.id); result.units.push(unit);
  }
  for (const original of internal) {
    const stream = structuredClone(original); stream.id = id('s'); stream.tag = tag('S', result.streams);
    stream.source.unitId = mapping.get(stream.source.unitId); stream.target.unitId = mapping.get(stream.target.unitId);
    if (stream.waypoints) stream.waypoints = stream.waypoints.map(({ x, y }) => ({ x: x + offset, y: y + offset }));
    result.streams.push(stream);
  }
  return { project: result, ids: new Set(mapping.values()) };
}
