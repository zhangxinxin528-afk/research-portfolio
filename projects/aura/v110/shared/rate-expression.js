// JSON expression foundation; reactor and native-bridge integration is a separate step.
const zero = [0, 0, 0, 0, 0]; // mol, m, s, K, kg
const units = { '1': zero, mol: [1, 0, 0, 0, 0], m: [0, 1, 0, 0, 0],
  s: [0, 0, 1, 0, 0], K: [0, 0, 0, 1, 0], kg: [0, 0, 0, 0, 1],
  J: [0, 2, -2, 0, 1], Pa: [0, -1, -2, 0, 1] };
const concentrationDimension = [1, -3, 0, 0, 0], rateDimension = [1, -3, -1, 0, 0], catalystRateDimension = [1, 0, -1, 0, -1];
const same = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 1e-10);
const combine = (a, b, scale = 1) => a.map((value, i) => value + scale * b[i]);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export class RateExpressionError extends Error {
  constructor(code, path, message) { super(message); this.name = 'RateExpressionError'; this.code = code; this.path = path; }
}
function fail(code, path, message) { throw new RateExpressionError(code, path, message); }
function finite(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail('RATE_NONFINITE', path, 'The model requires a finite number.');
  return value;
}

// SI units only: product/division of supported atoms, optional real exponents.
function dimension(unit, path) {
  if (typeof unit !== 'string' || !unit.length) fail('RATE_UNIT', path, 'Declare an SI unit.');
  const source = unit.replaceAll('mol/[m3.s]', 'mol/m^3/s').replaceAll('mol/[kgcat.s]', 'mol/kg/s').replaceAll('kgcat', 'kg').replaceAll('m3', 'm^3').replace(/\s+/g, '');
  if (!source.length) fail('RATE_UNIT', path, 'Declare an SI unit.');
  const token = /([A-Za-z]+|1)(?:\^(?:\(([-+]?\d+(?:\.\d+)?)\)|([-+]?\d+(?:\.\d+)?)))?/y;
  let result = [...zero], offset = 0, sign = 1;
  while (offset < source.length) {
    token.lastIndex = offset;
    const match = token.exec(source);
    if (!match || !Object.hasOwn(units, match[1])) fail('RATE_UNIT', path, `Unsupported SI unit: ${unit}.`);
    result = combine(result, units[match[1]], sign * Number(match[2] ?? match[3] ?? 1));
    offset = token.lastIndex;
    if (offset === source.length) break;
    const separator = source[offset++];
    if (!['*', '.', '/'].includes(separator) || offset === source.length) fail('RATE_UNIT', path, `Invalid SI unit: ${unit}.`);
    sign = separator === '/' ? -1 : 1;
  }
  return result;
}
function keys(node, allowed, path) {
  if (Object.keys(node).some(key => !allowed.includes(key))) fail('RATE_NODE', path, 'Unsupported expression field.');
}

export function computedTemperatureInRange(temperature, [minimum, maximum]) {
  const roundoff = 8 * Number.EPSILON * Math.max(Math.abs(minimum), Math.abs(maximum));
  return temperature >= minimum - roundoff && temperature <= maximum + roundoff;
}

export function compileRateExpression(definition) {
  if (!object(definition)) fail('RATE_DEFINITION', '', 'Enter a structured rate-expression definition.');
  keys(definition, ['phase', 'normalization', 'rateBasis', 'direction', 'temperatureUnit', 'temperatureRangeK', 'rateUnit', 'concentrations', 'parameters', 'expression'], '');
  if (!['vapor', 'liquid'].includes(definition.phase)) fail('RATE_PHASE', 'phase', 'Declare one vapor or liquid reaction phase.');
  if (definition.rateBasis !== 'base-reactant-consumption') fail('RATE_BASIS', 'rateBasis', 'Use base-reactant consumption per reactor volume.');
  if (!['forward', 'net'].includes(definition.direction)) fail('RATE_DIRECTION', 'direction', 'Declare a forward or signed net rate.');
  if (definition.temperatureUnit !== 'K') fail('RATE_UNIT', 'temperatureUnit', 'Temperature must use K.');
  const catalyst = definition.normalization === 'catalyst-mass';
  if (definition.normalization !== undefined && !catalyst) fail('RATE_BASIS', 'normalization', 'Declare catalyst-mass normalization or omit normalization for volume rates.');
  const expectedUnit = catalyst ? 'mol/[kgcat.s]' : 'mol/[m3.s]';
  if (definition.rateUnit !== expectedUnit) fail('RATE_UNIT', 'rateUnit', `Rate must use ${expectedUnit}.`);
  const range = definition.temperatureRangeK;
  if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isFinite) || !(range[0] > 0 && range[1] > range[0]))
    fail('RATE_RANGE', 'temperatureRangeK', 'Declare a positive, increasing kinetic-data temperature range.');
  if (!object(definition.concentrations) || !object(definition.parameters)) fail('RATE_DECLARATIONS', '', 'Declare concentrations and parameters as objects.');
  const concentrations = new Map(), parameters = new Map(), references = new Set();
  for (const [name, value] of Object.entries(definition.concentrations)) {
    if (!object(value)) fail('RATE_DECLARATION', `concentrations.${name}`, 'Declare compoundId and unit.');
    keys(value, ['compoundId', 'unit'], `concentrations.${name}`);
    if (typeof value.compoundId !== 'string' || !value.compoundId.trim()) fail('RATE_COMPOUND', `concentrations.${name}`, 'Declare a participating compound ID.');
    if (value.unit !== 'mol/m3') fail('RATE_UNIT', `concentrations.${name}.unit`, 'Concentration must use mol/m3.');
    concentrations.set(name, value.compoundId);
  }
  for (const [name, value] of Object.entries(definition.parameters)) {
    if (!object(value)) fail('RATE_DECLARATION', `parameters.${name}`, 'Declare value and unit.');
    keys(value, ['value', 'unit'], `parameters.${name}`);
    const constant = finite(value.value, `parameters.${name}.value`);
    parameters.set(name, { dimension: dimension(value.unit, `parameters.${name}.unit`), constant, evaluate: () => constant });
  }
  function compile(node, path) {
    if (typeof node === 'number') { finite(node, path); return { dimension: zero, constant: node, evaluate: () => node }; }
    if (!object(node)) fail('RATE_NODE', path, 'Use a number or a structured expression node.');
    if (Object.hasOwn(node, 'value')) {
      keys(node, ['value', 'unit'], path); const value = finite(node.value, path);
      return { dimension: dimension(node.unit, `${path}.unit`), constant: value, evaluate: () => value };
    }
    if (Object.hasOwn(node, 'temperature')) {
      keys(node, ['temperature'], path);
      if (node.temperature !== true) fail('RATE_NODE', path, 'The temperature node is {temperature:true}.');
      return { dimension: units.K, evaluate: state => state.temperatureK };
    }
    if (Object.hasOwn(node, 'concentration')) {
      keys(node, ['concentration'], path);
      if (!concentrations.has(node.concentration)) fail('RATE_VARIABLE', path, `Undeclared concentration: ${node.concentration}.`);
      const compound = concentrations.get(node.concentration); references.add(compound);
      return { dimension: concentrationDimension, evaluate: state => state.concentrations[compound] };
    }
    if (Object.hasOwn(node, 'parameter')) {
      keys(node, ['parameter'], path);
      if (!parameters.has(node.parameter)) fail('RATE_VARIABLE', path, `Undeclared parameter: ${node.parameter}.`);
      return parameters.get(node.parameter);
    }
    keys(node, ['op', 'args'], path);
    const unary = ['exp', 'log', 'sqrt', 'abs', 'negate'].includes(node.op);
    if (!(unary || ['+', '-', '*', '/', '^'].includes(node.op))) fail('RATE_OPERATOR', path, `Unsupported operator: ${node.op}.`);
    if (!Array.isArray(node.args) || node.args.length !== (unary ? 1 : 2)) fail('RATE_ARITY', path, 'Incorrect operator argument count.');
    const [a, b] = node.args.map((child, i) => compile(child, `${path}.args.${i}`));
    let output = a.dimension, operation;
    switch (node.op) {
      case '+': case '-':
        if (!same(a.dimension, b.dimension)) fail('RATE_DIMENSION', path, 'Addition and subtraction require matching units.');
        operation = node.op === '+' ? (x, y) => x + y : (x, y) => x - y; break;
      case '*': output = combine(a.dimension, b.dimension); operation = (x, y) => x * y; break;
      case '/': output = combine(a.dimension, b.dimension, -1); operation = (x, y) => x / y; break;
      case '^':
        if (!same(b.dimension, zero) || (!same(a.dimension, zero) && b.constant === undefined))
          fail('RATE_DIMENSION', path, 'A dimensional base needs a constant dimensionless exponent.');
        output = same(a.dimension, zero) ? zero : a.dimension.map(value => value * b.constant);
        operation = (x, y) => x ** y; break;
      case 'exp': case 'log':
        if (!same(a.dimension, zero)) fail('RATE_DIMENSION', path, `${node.op} requires a dimensionless argument.`);
        output = zero; operation = Math[node.op]; break;
      case 'sqrt': output = a.dimension.map(value => value / 2); operation = Math.sqrt; break;
      case 'abs': operation = Math.abs; break;
      case 'negate': operation = x => -x; break;
    }
    return { dimension: output, evaluate: state => {
      const result = operation(a.evaluate(state), b?.evaluate(state));
      if (!Number.isFinite(result)) fail('RATE_DOMAIN', path, `Nonfinite result in ${node.op}; check the model domain or denominator.`);
      return result;
    } };
  }
  const compiled = compile(definition.expression, 'expression');
  if (!same(compiled.dimension, catalyst ? catalystRateDimension : rateDimension)) fail('RATE_DIMENSION', 'expression', `The expression must produce ${expectedUnit}.`);
  const minimum = range[0], maximum = range[1], direction = definition.direction, compounds = [...references];
  return { compounds: [...compounds], rateUnit: definition.rateUnit, evaluate(state, { computedTemperature = false } = {}) {
    const temperature = finite(state.temperatureK, 'temperatureK');
    if (!(temperature > 0)) fail('RATE_TEMPERATURE', 'temperatureK', 'Temperature must be positive.');
    if (computedTemperature ? !computedTemperatureInRange(temperature, [minimum, maximum]) : temperature < minimum || temperature > maximum)
      fail('RATE_RANGE', 'temperatureK', 'Temperature is outside the declared kinetic-data range.');
    for (const compound of compounds) {
      const value = finite(state.concentrations?.[compound], `concentrations.${compound}`);
      if (value < 0) fail('RATE_CONCENTRATION', `concentrations.${compound}`, 'Concentration must be nonnegative.');
    }
    const rate = compiled.evaluate(state);
    if (direction === 'forward' && rate < 0) fail('RATE_SIGN', 'expression', 'A forward consumption rate must be nonnegative; use net for reversible rates.');
    return rate;
  } };
}

// Input is an already validated existing kinetic reaction. The pinned PFR/CSTR use R=8.314.
export function powerLawRateExpression(reaction) {
  const parameters = { R: { value: 8.314, unit: 'J/mol/K' } }, concentrations = {};
  const entries = Object.keys(reaction.stoichiometry);
  entries.forEach((compoundId, i) => { concentrations[`C${i}`] = { compoundId, unit: 'mol/m3' }; });
  const op = (name, ...args) => ({ op: name, args }), parameter = name => ({ parameter: name });
  function law(direction, source) {
    if (!source) return { value: 0, unit: 'mol/[m3.s]' };
    const order = Object.values(source.orders).reduce((sum, value) => sum + value, 0);
    parameters[`A_${direction}`] = { value: source.preExponentialFactor, unit: `mol^(${1 - order})*m^(${3 * order - 3})/s` };
    parameters[`E_${direction}`] = { value: source.activationEnergyJPerMol, unit: 'J/mol' };
    const k = op('*', parameter(`A_${direction}`), op('exp', op('negate', op('/', parameter(`E_${direction}`), op('*', parameter('R'), { temperature: true })))));
    let product = 1;
    entries.forEach((compound, i) => {
      const exponent = source.orders[compound] ?? 0;
      if (exponent !== 0) product = op('*', product, op('^', { concentration: `C${i}` }, exponent));
    });
    return op('*', k, product);
  }
  return { phase: reaction.phase, rateBasis: 'base-reactant-consumption', direction: 'net', temperatureUnit: 'K',
    temperatureRangeK: [...reaction.temperatureRangeK], rateUnit: 'mol/[m3.s]', concentrations, parameters,
    expression: op('-', law('forward', reaction.forward), law('reverse', reaction.reverse)) };
}

// Emit only validated AST nodes and numeric SI literals; never accept native script strings.
// This emits a volume-normalized rate. HetCat reactor normalization requires a separate adapter.
export function emitNativeRateExpression(definition, stoichiometry, reactor = 'pfr') {
  const compiled = compileRateExpression(definition), variables = {}, counters = { R: 0, P: 0, N: 0 };
  if (!['pfr', 'cstr'].includes(reactor)) fail('RATE_NATIVE_REACTOR', 'reactor', 'Select PFR or CSTR native expression mapping.');
  for (const [compound, coefficient] of Object.entries(stoichiometry)) {
    finite(coefficient, `stoichiometry.${compound}`);
    const prefix = coefficient < 0 ? 'R' : coefficient > 0 ? 'P' : 'N';
    variables[compound] = `${prefix}${++counters[prefix]}`;
  }
  for (const compound of compiled.compounds) {
    if (!Object.hasOwn(variables, compound)) fail('RATE_NATIVE_PARTICIPANT', `stoichiometry.${compound}`, 'Declare every rate participant in stoichiometry; use zero for an unchanged participant.');
  }
  function emit(node) {
    if (typeof node === 'number') return `(${node})`;
    if (Object.hasOwn(node, 'value')) return `(${node.value})`;
    if (Object.hasOwn(node, 'temperature')) return 'T';
    if (Object.hasOwn(node, 'concentration')) return variables[definition.concentrations[node.concentration].compoundId];
    if (Object.hasOwn(node, 'parameter')) return `(${definition.parameters[node.parameter].value})`;
    const argumentsText = node.args.map(emit);
    if (node.op === 'negate') return `(-${argumentsText[0]})`;
    if (['exp', 'log', 'sqrt', 'abs'].includes(node.op)) return `${node.op}(${argumentsText[0]})`;
    return `(${argumentsText[0]}${node.op}${argumentsText[1]})`;
  }
  return { numeratorExpression: emit(definition.expression), denominatorExpression: '1', nativeVariables: variables,
    phase: definition.phase, basis: 'molar concentration', amountUnits: 'mol/m3', rateUnits: definition.rateUnit,
    rateBasis: definition.rateBasis, direction: definition.direction, minimumTemperatureK: definition.temperatureRangeK[0], maximumTemperatureK: definition.temperatureRangeK[1] };
}
