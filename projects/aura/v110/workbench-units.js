export const unitOptions = {
  temperature: { '°C': { scale: 1, offset: 273.15 }, K: { scale: 1, offset: 0 } },
  pressure: { bar: { scale: 100000, offset: 0 }, kPa: { scale: 1000, offset: 0 }, Pa: { scale: 1, offset: 0 } },
  flow: { 'kg/h': { scale: 1 / 3600, offset: 0 }, 'kg/s': { scale: 1, offset: 0 } },
  molarFlow: { 'mol/s': { scale: 1, offset: 0 }, 'kmol/h': { scale: 1 / 3.6, offset: 0 } },
  power: { kW: { scale: 1000, offset: 0 }, W: { scale: 1, offset: 0 } },
};

export function fromSI(value, dimension, unit) {
  if (value == null) return undefined;
  const { scale, offset } = unitOptions[dimension][unit];
  return (value - offset) / scale;
}

export function toSI(value, dimension, unit) {
  const { scale, offset } = unitOptions[dimension][unit];
  return value * scale + offset;
}
