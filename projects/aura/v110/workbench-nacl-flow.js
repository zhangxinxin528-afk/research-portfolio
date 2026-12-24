import { svg, symbol, routeStream, pathData, placeStreamLabel } from './workbench-symbols.js';

const visualType = type => type === 'crystallizer' ? 'cstr' : type === 'vacuum_boiling' ? 'flash' : type;
const labels = { feed: 'Feed', product: 'Product', mixer: 'Mixer', splitter: 'Splitter',
  solids_separator: 'Solids separator', crystallizer: 'Crystallizer', vacuum_boiling: 'Vacuum evaporator' };

// Layout uses the actual producer/consumer graph; it adds no process equipment.
export function renderNaclFlowDiagram(project) {
  const ranks = new Map(project.units.filter(unit => unit.type === 'feed').map(unit => [unit.id, 0]));
  for (let pass = 0; pass < project.units.length; pass++) for (const edge of project.streams)
    if (ranks.has(edge.source.unitId)) ranks.set(edge.target.unitId,
      Math.max(ranks.get(edge.target.unitId) ?? 0, ranks.get(edge.source.unitId) + 1));
  const rows = new Map(), positions = new Map();
  for (const unit of project.units) {
    const rank = ranks.get(unit.id), row = rows.get(rank) ?? 0;
    positions.set(unit.id, { x: 90 + 180 * rank, y: 90 + 150 * row }); rows.set(rank, row + 1);
  }
  const width = 180 * (1 + Math.max(...ranks.values())), height = 50 + 150 * Math.max(...rows.values());
  const visualUnits = project.units.map(unit => ({ ...unit, ...positions.get(unit.id), type: visualType(unit.type) }));
  const diagram = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': 'Connected NaCl flowsheet',
    style: 'width:100%;min-width:700px;min-height:240px;color:var(--ink,#50677c);font-size:11px' });
  const arrow = svg('marker', { id: 'nacl-flow-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' });
  arrow.append(svg('path', { d: 'M0 0L10 5L0 10Z', fill: 'currentColor' }));
  const defs = svg('defs'); defs.append(arrow); diagram.append(defs);
  const occupied = [];
  for (const edge of project.streams) {
    const points = routeStream(edge, visualUnits), label = placeStreamLabel(points, edge.id, visualUnits, occupied);
    const line = svg('path', { d: pathData(points), fill: 'none', stroke: 'currentColor',
      'stroke-width': 1.3, 'marker-end': 'url(#nacl-flow-arrow)' });
    line.append(svg('title', {}, `${edge.id}: ${edge.source.unitId}.${edge.source.port} → ${edge.target.unitId}.${edge.target.port}`));
    diagram.append(line, svg('text', { x: label.x, y: label.y - 8, 'text-anchor': 'middle' }, edge.id));
    occupied.push(label);
  }
  for (const unit of project.units) {
    const position = positions.get(unit.id), group = svg('g', { transform: `translate(${position.x} ${position.y})` });
    group.append(symbol(visualType(unit.type)), svg('text', { y: 66, 'text-anchor': 'middle', 'font-weight': 600 }, unit.id),
      svg('text', { y: 82, 'text-anchor': 'middle' }, labels[unit.type]));
    if (unit.type === 'crystallizer') group.append(svg('path', { d: 'M-13 14l7 -9 7 9 -7 9ZM3 16l6 -8 6 8 -6 8Z',
      fill: 'none', stroke: 'currentColor' }));
    diagram.append(group);
  }
  return diagram;
}
