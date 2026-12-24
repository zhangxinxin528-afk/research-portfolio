const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}
export const TYPES = {
  absorption_column: { label: 'Absorption / Stripping', code: 'ABSORPTION', prefix: 'A', ports: [
    ...['in', 'in2', 'in3', 'in4', 'in5', 'in6'].map((name, index) => ({ name, label: `Feed ${index + 1}`, x: -50, y: -45 + 18 * index, dx: -1, dy: 0, direction: 'in' })),
    { name: 'top', label: 'Top', x: 50, y: -40, dx: 1, dy: 0, direction: 'out' }, { name: 'bottoms', label: 'Bottoms', x: 50, y: 40, dx: 1, dy: 0, direction: 'out' }] },
  equilibrium_reactor: { label: 'Equilibrium reactor', code: 'EQUILIBRIUM', prefix: 'RE', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'vapor', label: 'Vapor outlet', x: 0, y: -60, dx: 0, dy: -1, direction: 'out' }, { name: 'liquid', label: 'Liquid outlet', x: 0, y: 60, dx: 0, dy: 1, direction: 'out' }] },
  gibbs_reactor: { label: 'Gibbs reactor', code: 'GIBBS', prefix: 'RG', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'vapor', label: 'Vapor outlet', x: 0, y: -60, dx: 0, dy: -1, direction: 'out' }, { name: 'liquid', label: 'Liquid outlet', x: 0, y: 60, dx: 0, dy: 1, direction: 'out' }] },
  cstr: { label: 'Stirred-tank reactor', code: 'CSTR', prefix: 'CSTR', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'out', label: 'Outlet', x: 50, y: 0, dx: 1, dy: 0, direction: 'out' }] },
  pfr: { label: 'Plug-flow reactor', code: 'PFR', prefix: 'PFR', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'out', label: 'Outlet', x: 50, y: 0, dx: 1, dy: 0, direction: 'out' }] },
  solids_separator: { label: 'Solids separator', code: 'SOLIDS SEPARATOR', prefix: 'SS', ports: [{ name: 'in', label: 'Slurry', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'fluid', label: 'Fluid', x: 50, y: -20, dx: 1, dy: 0, direction: 'out' }, { name: 'solids', label: 'Wet solids', x: 0, y: 60, dx: 0, dy: 1, direction: 'out' }] },
  feed: { label: 'Feed', code: 'FEED', prefix: 'F', ports: [{ name: 'out', label: 'Outlet', x: 50, y: 0, dx: 1, dy: 0, direction: 'out' }] },
  distillation_column: { label: 'Distillation column', code: 'DISTILLATION', prefix: 'T', ports: [{ name: 'in', label: 'Feed', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'distillate', label: 'Distillate', x: 50, y: -40, dx: 1, dy: 0, direction: 'out' }, { name: 'bottoms', label: 'Bottoms', x: 50, y: 40, dx: 1, dy: 0, direction: 'out' }] },
  product: { label: 'Product', code: 'PRODUCT', prefix: 'P', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }] },
  recycle: { label: 'Recycle', code: 'RECYCLE', prefix: 'RC', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'out', label: 'Outlet', x: 50, y: 0, dx: 1, dy: 0, direction: 'out' }] },
  heater: { label: 'Heater / Cooler', code: 'HEATER', prefix: 'E', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'out', label: 'Outlet', x: 50, y: 0, dx: 1, dy: 0, direction: 'out' }] },
  mixer: { label: 'Mixer', code: 'MIXER', prefix: 'M', ports: [{ name: 'in1', label: 'Inlet 1', x: -50, y: -20, dx: -1, dy: 0, direction: 'in' }, { name: 'in2', label: 'Inlet 2', x: -50, y: 20, dx: -1, dy: 0, direction: 'in' }, { name: 'out', label: 'Outlet', x: 50, y: 0, dx: 1, dy: 0, direction: 'out' }] },
  splitter: { label: 'Splitter', code: 'SPLITTER', prefix: 'SP', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'out1', label: 'Outlet 1', x: 50, y: -25, dx: 1, dy: 0, direction: 'out' }, { name: 'out2', label: 'Outlet 2', x: 50, y: 25, dx: 1, dy: 0, direction: 'out' }] },
  flash: { label: 'Flash separator', code: 'SEPARATOR', prefix: 'V', ports: [{ name: 'in', label: 'Inlet', x: -40, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'vapor', label: 'Vapor', x: 0, y: -60, dx: 0, dy: -1, direction: 'out' }, { name: 'liquid', label: 'Liquid', x: 0, y: 60, dx: 0, dy: 1, direction: 'out' }] },
  three_phase_separator: { label: 'Three-phase separator', code: 'VLL', prefix: 'V', ports: [{ name: 'in', label: 'Inlet', x: -40, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'vapor', label: 'Vapor', x: 0, y: -60, dx: 0, dy: -1, direction: 'out' }, { name: 'liquid', label: 'Liquid 1', x: 0, y: 60, dx: 0, dy: 1, direction: 'out' }, { name: 'liquid2', label: 'Liquid 2', x: 40, y: 28, dx: 1, dy: 0, direction: 'out' }] },
  pump: { label: 'Pump', code: 'PUMP', prefix: 'PU', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'out', label: 'Outlet', x: 50, y: -28, dx: 1, dy: 0, direction: 'out' }] },
  compressor: { label: 'Compressor', code: 'COMPRESSOR', prefix: 'K', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'out', label: 'Outlet', x: 50, y: 0, dx: 1, dy: 0, direction: 'out' }] },
  expander: { label: 'Expander', code: 'EXPANDER', prefix: 'EXP', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'out', label: 'Outlet', x: 50, y: 0, dx: 1, dy: 0, direction: 'out' }] },
  conversion_reactor: { label: 'Conversion reactor', code: 'CONVERSION REACTOR', prefix: 'R', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'vapor', label: 'Vapor outlet', x: 0, y: -60, dx: 0, dy: -1, direction: 'out' }, { name: 'liquid', label: 'Liquid outlet', x: 0, y: 60, dx: 0, dy: 1, direction: 'out' }] },
  valve: { label: 'Valve', code: 'VALVE', prefix: 'FV', ports: [{ name: 'in', label: 'Inlet', x: -50, y: 0, dx: -1, dy: 0, direction: 'in' }, { name: 'out', label: 'Outlet', x: 50, y: 0, dx: 1, dy: 0, direction: 'out' }] },
  heat_exchanger: { label: 'Heat exchanger', code: 'HEAT EXCHANGER', prefix: 'HX', ports: [{ name: 'hot_in', label: 'Hot inlet', x: -60, y: -20, dx: -1, dy: 0, direction: 'in' }, { name: 'hot_out', label: 'Hot outlet', x: 60, y: -20, dx: 1, dy: 0, direction: 'out' }, { name: 'cold_in', label: 'Cold inlet', x: 60, y: 20, dx: 1, dy: 0, direction: 'in' }, { name: 'cold_out', label: 'Cold outlet', x: -60, y: 20, dx: -1, dy: 0, direction: 'out' }] },
};
export function symbol(type) {
  const equipmentType = TYPES[type];
  if (equipmentType?.icon) {
    const shape = symbol(equipmentType.icon);
    if (equipmentType.icon === 'mixer' && equipmentType.ports.length === 4)
      shape.append(svg('path',{d:'M-50 0H-28',fill:'none'}));
    if (equipmentType.icon === 'cstr' && equipmentType.ports.length === 3)
      shape.append(svg('path',{d:'M-50 -26H-27',fill:'none'}));
    return shape;
  }
  const group = svg('g', { class: 'symbol' });
  const path = (d) => group.append(svg('path', { d, fill: 'none' }));
  if (type === 'feed' || type === 'product') {
    group.append(svg('path', { d: 'M-42 -13H17V-24L47 0L17 24V13H-42Z' }));
    path(type === 'feed' ? 'M47 0H50' : 'M-50 0H-42');
  } else if (type === 'recycle') {
    group.append(svg('circle', { cx: 0, cy: 0, r: 28 }));
    path('M-50 0H-28M28 0H50M-17 -7A18 18 0 0 1 17 -7L10 -10M17 -7L19 -15M17 7A18 18 0 0 1 -17 7L-10 10M-17 7L-19 15');
  } else if (type === 'cstr') {
    group.append(svg('rect', { x: -28, y: -34, width: 56, height: 68, rx: 12 }));
    path('M-50 0H-28M28 0H50M0 -34V17M-16 11L16 23M-16 23L16 11M-10 -43H10V-34');
  } else if (type === 'heater') {
    group.append(svg('circle', { cx: 0, cy: 0, r: 32 }));
    path('M-50 0H-32M32 0H50M-23 0L-14 -13L-4 13L6 -13L16 13L24 0');
  } else if (type === 'mixer') {
    group.append(svg('path', { d: 'M-28 -34L32 0L-28 34Z' }));
    path('M-50 -20H-28M-50 20H-28M32 0H50');
  } else if (type === 'solids_separator') {
    group.append(svg('path', { d: 'M-28 -32H28V18L0 42L-28 18Z' }));
    path('M-50 0H-28M28 -20H50M0 42V60M-25 7H25M-18 -8H-15M-4 -13H-1M11 -5H14');
    group.append(svg('path', { d: 'M-24 12H24', 'stroke-dasharray': '3 3', fill: 'none' }));
  } else if (type === 'splitter') {
    path('M-50 0H-15L15 -25H50M-15 0L15 25H50M31 -32L40 -25L31 -18M31 18L40 25L31 32');
  } else if (['distillation_column', 'absorption_column'].includes(type)) {
    group.append(svg('rect', { x: -23, y: -53, width: 46, height: 106, rx: 14 }));
    path('M-50 0H-23M23 -40H50M23 40H50M-23 -29H23M-23 -13H23M-23 13H23M-23 29H23');
    if (type === 'absorption_column') for (const port of TYPES[type].ports.filter(port => port.direction === 'in')) path(`M${port.x} ${port.y}H-23`);
  } else if (['flash', 'three_phase_separator'].includes(type)) {
    group.append(svg('path', { d: 'M-25 -31C-25 -49 25 -49 25 -31V31C25 49 -25 49 -25 31Z' }));
    path('M-40 0H-25M0 -44V-60M0 44V60M-24 20H24');
    group.append(svg('path', { d: 'M-24 -29Q0 -20 24 -29M-24 30Q0 21 24 30', stroke: '#9aadb9', 'stroke-width': 1, fill: 'none' }));
  } else if (type === 'pump') {
    group.append(svg('circle', { cx: 0, cy: 0, r: 28 }));
    path('M-50 0H-28M0 -28H50M-21 20L-31 36H31L21 20M-11 -13L17 0L-11 13Z');
  } else if (type === 'compressor' || type === 'expander') {
    group.append(svg('path', { d: type === 'compressor' ? 'M-30 -32L30 -16V16L-30 32Z' : 'M-30 -16L30 -32V32L-30 16Z' }));
    path('M-50 0H-30M30 0H50M-14 0H14M6 -7L14 0L6 7');
  } else if (type === 'valve') {
    group.append(svg('path', { d: 'M-28 -23L28 23V-23L-28 23Z' }));
    path('M-50 0H-28M28 0H50M0 0V-37M-16 -37H16');
  } else if (type === 'heat_exchanger') {
    group.append(svg('rect', { x: -44, y: -31, width: 88, height: 62, rx: 18 }));
    path('M-60 -20H-30L-20 -10H20L30 -20H60M60 20H30L20 10H-20L-30 20H-60');
    group.append(svg('path', { d: 'M-29 0H29', 'stroke-dasharray': '4 3', fill: 'none' }));
  } else if (type === 'pfr') {
    group.append(svg('rect', { x: -36, y: -18, width: 72, height: 36, rx: 12 }));
    path('M-50 0H-36M36 0H50M-25 -10H25M-25 10H25M-18 0H18M11 -5L18 0L11 5');
  } else if (['conversion_reactor', 'equilibrium_reactor', 'gibbs_reactor'].includes(type)) {
    group.append(svg('rect', { x: -26, y: -37, width: 52, height: 74, rx: 15 }));
    path('M-50 0H-26M0 -60V-37M0 37V60');
    if (type === 'conversion_reactor') path('M0 -27V12M-15 9L15 15M-15 15L15 9');
    else if (type === 'equilibrium_reactor') path('M-14 -8H14L8 -14M-14 8H14M-14 8L-8 14');
    else group.append(svg('text', { x: 0, y: 8, 'text-anchor': 'middle', 'font-size': 24, stroke: 'none', fill: 'currentColor' }, 'G'));
  }
  return group;
}
export function rotatePoint({ x, y }, rotation = 0) {
  const [cos, sin] = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] }[rotation];
  return { x: cos * x - sin * y, y: sin * x + cos * y };
}
export const symbolScale = unit => Number.isFinite(unit?.symbolScale) ? Math.min(3, Math.max(.5, unit.symbolScale)) : 1;
export function withSymbolScale(project, id, desired) {
  const updated = structuredClone(project);
  const item = updated.units.find(unit => unit.id === id);
  if (!item || !Number.isFinite(desired)) return updated;
  const scale = Math.max(.5, Math.min(3, Math.round(desired * 20) / 20));
  if (scale === 1) delete item.symbolScale;
  else item.symbolScale = scale;
  return updated;
}
export function portPosition(unit, portName) {
  const port = TYPES[unit.type].ports.find((item) => item.name === portName);
  const point = rotatePoint(port, unit.rotation), direction = rotatePoint({ x: port.dx, y: port.dy }, unit.rotation);
  const scale = symbolScale(unit);
  return { ...port, x: unit.x + point.x * scale, y: unit.y + point.y * scale, dx: direction.x, dy: direction.y };
}
export function visiblePorts(unit, streams) {
  const ports = TYPES[unit.type].ports;
  if (unit.type !== 'absorption_column') return ports;
  const used = new Set(streams.filter(stream => stream.target.unitId === unit.id).map(stream => stream.target.port));
  const next = ports.find(port => port.direction === 'in' && !used.has(port.name) && !['in', 'in2'].includes(port.name));
  return ports.filter(port => port.direction === 'out' || ['in', 'in2', next?.name].includes(port.name) || used.has(port.name));
}
const snap = (value) => Math.round(value / 20) * 20;
export function compactPath(points) {
  const out = [];
  for (const point of points) {
    if (out.length && point.x === out.at(-1).x && point.y === out.at(-1).y) continue;
    if (out.length > 1) {
      const a = out.at(-2), b = out.at(-1);
      if ((a.x === b.x && b.x === point.x && (b.y - a.y) * (point.y - b.y) >= 0)
        || (a.y === b.y && b.y === point.y && (b.x - a.x) * (point.x - b.x) >= 0)) out.pop();
    }
    out.push(point);
  }
  return out;
}
export function routeStream(stream, units) {
  const from = units.find((unit) => unit.id === stream.source.unitId);
  const to = units.find((unit) => unit.id === stream.target.unitId);
  const a = portPosition(from, stream.source.port), b = portPosition(to, stream.target.port);
  const start = { x: a.x + a.dx * 30, y: a.y + a.dy * 30 };
  const end = { x: b.x + b.dx * 30, y: b.y + b.dy * 30 };
  if (stream.waypoints?.length) {
    const points = [a, start];
    for (const next of [...stream.waypoints, end]) {
      const prev = points.at(-1);
      if (prev.x !== next.x && prev.y !== next.y) points.push({ x: next.x, y: prev.y });
      points.push(next);
    }
    points.push(b);
    return compactPath(points);
  }
  // Compare simple orthogonal lanes; penalties keep routes out of equipment bodies.
  const xs = [snap((start.x + end.x) / 2), start.x, end.x];
  const ys = [snap((start.y + end.y) / 2), start.y, end.y];
  for (const unit of units) {
    const scale = symbolScale(unit);
    xs.push(unit.x - 80 * scale, unit.x + 80 * scale);
    ys.push(unit.y - 90 * scale, unit.y + (scale > 1 ? 108 : 90) * scale);
  }
  const candidates = [];
  for (const x of new Set(xs)) candidates.push([a, start, { x, y: start.y }, { x, y: end.y }, end, b]);
  for (const y of new Set(ys)) candidates.push([a, start, { x: start.x, y }, { x: end.x, y }, end, b]);
  const score = (points) => {
    let cost = points.length * 8;
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1], q = points[i];
      cost += Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
      for (const unit of units) {
        const sideways = unit.rotation === 90 || unit.rotation === 270;
        const box = unit.type.startsWith('ni_') ? [56, 61] : ['flash', 'three_phase_separator', 'conversion_reactor', 'equilibrium_reactor', 'gibbs_reactor'].includes(unit.type) ? [29, 47] : unit.type === 'heat_exchanger' ? [48, 34] : [36, 36];
        const scale = symbolScale(unit);
        const halfW = box[sideways ? 1 : 0] * scale, halfH = box[sideways ? 0 : 1] * scale;
        if (p.x === q.x && p.x > unit.x - halfW && p.x < unit.x + halfW && Math.max(p.y, q.y) > unit.y - halfH && Math.min(p.y, q.y) < unit.y + halfH) cost += 100000;
        if (p.y === q.y && p.y > unit.y - halfH && p.y < unit.y + halfH && Math.max(p.x, q.x) > unit.x - halfW && Math.min(p.x, q.x) < unit.x + halfW) cost += 100000;
      }
    }
    return cost;
  };
  return candidates.map(compactPath).map(p=>({p,cost:score(p)})).reduce((a,b)=>a.cost<=b.cost?a:b).p;
}
export const pathData = (points) => points.map((point, index) => `${index ? 'L' : 'M'}${point.x} ${point.y}`).join(' ');

/** x/y anchor the label rectangle's center; render text at y + 3.5 for the 10px label font. */
export function placeStreamLabel(points, tag, units, occupied = []) {
  const width = Math.max(32, [...tag].reduce((sum, char) => sum + (char.charCodeAt(0) > 127 ? 10 : 6.5), 12));
  const height = 17;
  // Include the equipment name/type beneath the symbol, matching its canvas hit box.
  const obstacles = [...units.map(unit => {
    const scale = symbolScale(unit);
    return { x: unit.x, y: unit.y + 14.5 * scale, width: 132 * scale, height: 161 * scale };
  }), ...occupied];
  const segments = points.slice(1).map((b, i) => ({ a: points[i], b, length: Math.abs(b.x - points[i].x) + Math.abs(b.y - points[i].y) }))
    .sort((a, b) => b.length - a.length);
  const candidates = [];
  for (const { a, b } of segments) for (const fraction of [0.5, 0.25, 0.75, 0.125, 0.875]) {
    const x = a.x + (b.x - a.x) * fraction, y = a.y + (b.y - a.y) * fraction;
    if (a.y === b.y) {
      candidates.push({ x, y: y - height / 2 - 7, width, height }, { x, y: y + height / 2 + 7, width, height });
    } else {
      candidates.push({ x: x + width / 2 + 7, y, width, height }, { x: x - width / 2 - 7, y, width, height });
    }
  }
  const overlap = candidate => obstacles.reduce((sum, box) => {
    const w = Math.max(0, Math.min(candidate.x + width / 2, box.x + box.width / 2 + 4)
      - Math.max(candidate.x - width / 2, box.x - box.width / 2 - 4));
    const h = Math.max(0, Math.min(candidate.y + height / 2, box.y + box.height / 2 + 4)
      - Math.max(candidate.y - height / 2, box.y - box.height / 2 - 4));
    return sum + w * h;
  }, 0);
  return candidates.map(p=>({p,cost:overlap(p)})).reduce((a,b)=>a.cost<=b.cost?a:b).p;
}
