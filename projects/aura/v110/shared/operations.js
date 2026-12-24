import { PORTS, validateProject } from './model.js';

export class WorkspaceOperationError extends Error {
  constructor(code, message, status = 400, issues) { super(message); Object.assign(this, { code, status, issues }); }
}
const fail = (code, message, status = 400) => { throw new WorkspaceOperationError(code, message, status); };
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required });
const id = { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9_-]{0,63}$' };
const point = object({ x: { type: 'number' }, y: { type: 'number' } });
const endpoint = object({ unitId: id, port: { type: 'string' } });
const tag = { type: 'string', minLength: 1, maxLength: 80 };
const unit = object({ id, tag, type: { enum: Object.keys(PORTS) }, x: { type: 'number' }, y: { type: 'number' },
  rotation: { enum: [0, 90, 180, 270] }, spec: { type: 'object' }, provenance: {} }, ['id', 'tag', 'type', 'x', 'y', 'spec']);
const stream = object({ id, tag, source: endpoint, target: endpoint, waypoints: { type: 'array', maxItems: 100, items: point }, provenance: {} }, ['id', 'tag', 'source', 'target']);
const op = (type, fields, required) => object({ type: { const: type }, ...fields }, ['type', ...(required ?? Object.keys(fields))]);
export const workspaceOperationSchema = { oneOf: [
  op('add_unit', { unit }), op('remove_unit', { unitId: id }),
  op('move_units', { positions: { type: 'array', minItems: 1, maxItems: 100, items: object({ unitId: id, x: { type: 'number' }, y: { type: 'number' } }) } }),
  op('update_unit', { unitId: id, tag, rotation: { enum: [0, 90, 180, 270] } }, ['unitId']),
  op('set_unit_spec', { unitId: id, spec: { type: 'object' }, unsetFields: { type: 'array', uniqueItems: true, items: { type: 'string' } } }, ['unitId', 'spec']),
  op('add_stream', { stream }), op('remove_stream', { streamId: id }),
  op('update_stream', { streamId: id, tag, source: endpoint, target: endpoint, waypoints: { type: 'array', maxItems: 100, items: point } }, ['streamId']),
  op('set_project_fields', { fields: object({ name: { type: 'string' }, propertyMethod: { type: 'string' }, compounds: { type: 'array', items: { type: 'string' } },
    thermo: { type: 'object' }, reactions: { type: 'array' }, reactionSets: { type: 'array' }, provenance: {} }, []),
    unsetFields: { type: 'array', uniqueItems: true, items: { enum: ['thermo', 'reactions', 'reactionSets', 'provenance'] } } }, ['fields']),
  op('replace_project', { project: { type: 'object', description: 'Complete schemaVersion=3 project. Explicitly requested new designs only.' } }),
] };
export const operationRequestSchema = object({ expectedRevision: { type: 'integer', minimum: 0 },
  requestId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,96}$', description: 'Unique ID for this batch. Reuse the SAME ID and arguments after an uncertain response; never reuse it for a different edit.' },
  operations: { type: 'array', minItems: 1, maxItems: 100, items: workspaceOperationSchema } });

// The schema is published to agents; this runtime check also rejects extra fields and unsafe keys.
function shape(value, schema, path = 'command') {
  if (schema.oneOf) {
    const selected = schema.oneOf.find(s => s.properties?.type?.const === value?.type);
    if (!selected) fail('INVALID_OPERATION', `${path}: unsupported operation type.`);
    return shape(value, selected, path);
  }
  if (schema.const !== undefined && value !== schema.const || schema.enum && !schema.enum.includes(value)) fail('INVALID_OPERATION', `${path}: unsupported value.`);
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('INVALID_OPERATION', `${path}: expected an object.`);
    for (const key of Object.keys(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key) || schema.additionalProperties === false && !Object.hasOwn(schema.properties, key))
        fail('INVALID_OPERATION', `${path}.${key}: unsupported field.`);
      if (schema.properties?.[key]) shape(value[key], schema.properties[key], `${path}.${key}`);
    }
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) fail('INVALID_OPERATION', `${path}.${key}: required field.`);
  } else if (schema.type === 'array') {
    if (!Array.isArray(value) || value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity)) fail('INVALID_OPERATION', `${path}: invalid array length.`);
    if (schema.uniqueItems && new Set(value.map(v => JSON.stringify(v))).size !== value.length) fail('INVALID_OPERATION', `${path}: duplicate items.`);
    if (schema.items) value.forEach((item, i) => shape(item, schema.items, `${path}[${i}]`));
  } else if (schema.type === 'number' || schema.type === 'integer') {
    if (!Number.isFinite(value) || schema.type === 'integer' && !Number.isSafeInteger(value) || value < (schema.minimum ?? -Infinity)) fail('INVALID_OPERATION', `${path}: invalid number.`);
  } else if (schema.type === 'string') {
    if (typeof value !== 'string' || value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? Infinity) || schema.pattern && !new RegExp(schema.pattern).test(value)) fail('INVALID_OPERATION', `${path}: invalid string.`);
  }
}
export function checkOperationRequest(body) { shape(body, operationRequestSchema); return body; }
export function checkVersionedRequest(body) {
  if (!Number.isSafeInteger(body?.expectedRevision) || body.expectedRevision < 0 || typeof body.requestId !== 'string' || !/^[A-Za-z0-9_-]{1,96}$/.test(body.requestId))
    fail('INVALID_OPERATION', 'Supply expectedRevision and a requestId (1–96 letters, digits, underscores or hyphens).');
}
export function replayReceipt(receipts, body, namespace = '') {
  checkVersionedRequest(body);
  const key = `${namespace}:${body.requestId}`, signature = JSON.stringify(body);
  const existing = (receipts ?? []).find(record => record.key === key);
  if (existing && existing.signature !== signature) fail('REQUEST_ID_CONFLICT', 'This requestId was already used with different arguments.', 409);
  return { key, signature, existing };
}
export function applyWorkspaceOperations(current, operations) {
  shape(operations, operationRequestSchema.properties.operations, 'operations');
  let project = structuredClone(current);
  const changes = [];
  const find = (kind, id) => project[kind].find(item => item.id === id) ?? fail('OBJECT_NOT_FOUND', `${kind}: ${id} does not exist.`, 404);
  for (const action of operations) {
    switch (action.type) {
      case 'add_unit':
        if (project.units.some(u => u.id === action.unit.id)) fail('DUPLICATE_ID', `Unit ${action.unit.id} already exists.`, 409);
        project.units.push(structuredClone(action.unit)); break;
      case 'remove_unit': {
        find('units', action.unitId);
        const removedStreams = project.streams.filter(s => s.source.unitId === action.unitId || s.target.unitId === action.unitId).map(s => s.id);
        project.units = project.units.filter(u => u.id !== action.unitId);
        project.streams = project.streams.filter(s => !removedStreams.includes(s.id));
        changes.push({ type: action.type, unitId: action.unitId, removedStreams }); continue;
      }
      case 'move_units': {
        if (new Set(action.positions.map(p => p.unitId)).size !== action.positions.length) fail('INVALID_OPERATION', 'move_units contains duplicate unit IDs.');
        const deltas = new Map(action.positions.map(p => { const u = find('units', p.unitId); return [p.unitId, { x: p.x - u.x, y: p.y - u.y }]; }));
        for (const p of action.positions) Object.assign(find('units', p.unitId), { x: p.x, y: p.y });
        for (const s of project.streams) {
          const a = deltas.get(s.source.unitId), b = deltas.get(s.target.unitId);
          if (!a && !b) continue;
          s.waypoints = a && b && a.x === b.x && a.y === b.y ? (s.waypoints ?? []).map(p => ({ x: p.x + a.x, y: p.y + a.y })) : [];
        }
        break;
      }
      case 'update_unit': {
        const u = find('units', action.unitId);
        for (const key of ['tag', 'rotation']) if (Object.hasOwn(action, key)) u[key] = action[key]; break;
      }
      case 'set_unit_spec': {
        const u = find('units', action.unitId);
        for (const field of action.unsetFields ?? []) {
          if (['__proto__', 'constructor', 'prototype'].includes(field)) fail('INVALID_OPERATION', 'Unsafe specification field.');
          delete u.spec[field];
        }
        Object.assign(u.spec, structuredClone(action.spec)); break;
      }
      case 'add_stream':
        if (project.streams.some(s => s.id === action.stream.id)) fail('DUPLICATE_ID', `Stream ${action.stream.id} already exists.`, 409);
        project.streams.push(structuredClone(action.stream)); break;
      case 'remove_stream': find('streams', action.streamId); project.streams = project.streams.filter(s => s.id !== action.streamId); break;
      case 'update_stream': {
        const s = find('streams', action.streamId);
        for (const key of ['tag', 'source', 'target', 'waypoints']) if (Object.hasOwn(action, key)) s[key] = structuredClone(action[key]);
        if ((action.source || action.target) && !action.waypoints) s.waypoints = []; break;
      }
      case 'set_project_fields':
        for (const field of action.unsetFields ?? []) delete project[field];
        Object.assign(project, structuredClone(action.fields)); break;
      case 'replace_project': project = structuredClone(action.project); break;
    }
    changes.push({ type: action.type, ...(action.unitId ? { unitId: action.unitId } : {}), ...(action.streamId ? { streamId: action.streamId } : {}),
      ...(action.unit ? { unitId: action.unit.id } : {}), ...(action.stream ? { streamId: action.stream.id } : {}), ...(action.positions ? { unitIds: action.positions.map(p => p.unitId) } : {}) });
  }
  const checked = validateProject(project);
  if (!checked.ok) throw new WorkspaceOperationError('INVALID_PROJECT', 'The whole batch was rejected. No edits were applied.', 422, checked.issues);
  return { project: checked.project, changes };
}
