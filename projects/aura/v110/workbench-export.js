import { svg } from './workbench-symbols.js';

const drawingStyle = `
svg { font-family: Inter, "Segoe UI", "Microsoft YaHei", sans-serif; }
.symbol { fill: #fbfdfe; stroke: #344f65; stroke-width: 1.9; stroke-linejoin: round; stroke-linecap: round; }
.equipment-tag { font-size: 12px; font-weight: 650; fill: #263f53; text-anchor: middle; }
.equipment-type { font-size: 9px; fill: #81919e; text-anchor: middle; }
.stream-shadow { stroke: #fff; stroke-width: 7; fill: none; }
.stream-line { stroke: #526a80; stroke-width: 1.6; fill: none; stroke-linejoin: round; marker-end: url(#flow-arrow); }
.stream-label-bg { fill: #fbfdfe; stroke: #d6e1e8; stroke-width: .7; rx: 3; }
.stream-label { font-size: 10px; font-weight: 600; fill: #567083; text-anchor: middle; }
.stream-values { font-size: 9px; fill: #8a9aa6; text-anchor: middle; }
`;

export function drawingBounds(boxes) {
  if (!boxes.length) return { x: 0, y: 0, width: 800, height: 500 };
  const x = Math.min(...boxes.map(box => box.x)) - 32;
  const y = Math.min(...boxes.map(box => box.y)) - 32;
  return { x, y,
    width: Math.max(...boxes.map(box => box.x + box.width)) - x + 32,
    height: Math.max(...boxes.map(box => box.y + box.height)) - y + 32 };
}

export function buildFlowsheetSvg(canvas, name) {
  const drawing = svg('svg', { xmlns: 'http://www.w3.org/2000/svg', role: 'img' });
  drawing.append(svg('title', {}, name), svg('style', {}, drawingStyle));
  const defs = svg('defs');
  defs.append(canvas.querySelector('#flow-arrow').cloneNode(true)); drawing.append(defs);
  const layers = ['#stream-layer', '#unit-layer'].map(selector => canvas.querySelector(selector));
  const boxes = layers.filter(layer => layer.children.length).map(layer => layer.getBBox());
  // getBBox uses SVG drawing coordinates, including text beyond the current viewport.
  // Measuring the live layers preserves font metrics; removed editor overlays can add padding.
  const { x, y, width, height } = drawingBounds(boxes);
  drawing.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
  drawing.setAttribute('width', Math.ceil(width)); drawing.setAttribute('height', Math.ceil(height));
  drawing.append(svg('rect', { x, y, width, height, fill: '#fff' }));
  for (const layer of layers) {
    const copy = layer.cloneNode(true);
    copy.removeAttribute('id');
    for (const handle of copy.querySelectorAll('.symbol-resize')) handle.remove();
    for (const control of copy.querySelectorAll('[data-port], .equipment-hit, .selection-box, .stream-hit, .segment-handle, .bend-handle, .issue-dot, .issue-outline, .equipment-status')) control.remove();
    for (const element of copy.querySelectorAll('*')) {
      element.classList.remove('selected', 'issue-highlight');
      for (const attribute of [...element.attributes]) if (attribute.name.startsWith('data-')) element.removeAttribute(attribute.name);
    }
    drawing.append(copy);
  }
  return drawing;
}

export function serializeFlowsheetSvg(canvas, name) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(buildFlowsheetSvg(canvas, name));
}

export function exportFlowsheet(canvas, name) {
  const content = serializeFlowsheetSvg(canvas, name);
  const url = URL.createObjectURL(new Blob([content], { type: 'image/svg+xml;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = `${name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'aura-flowsheet'}.svg`;
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
