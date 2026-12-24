import { compounds } from './browser-thermo.js';

export function createBrowserTemplate(name) {
  if (!['blank', 'browser-flash', 'browser-train', 'gas-flash'].includes(name)) throw new Error(`Unknown browser template: ${name}`);
  const project = { schemaVersion: 3, name: 'Light hydrocarbon flash', propertyMethod: 'peng-robinson', compounds: Object.keys(compounds), units: [], streams: [],
    provenance: { source: 'lunaV0.1 browser demonstration; educational assumptions, not an industrial design.' } };
  if (name === 'blank') { project.name = 'Browser project'; return project; }
  const unit = (id, type, x, y, spec = {}) => { project.units.push({ id, tag: id.toUpperCase(), type, x, y, spec }); };
  const connect = (id, from, sourcePort, to, targetPort) => project.streams.push({ id, tag: id.toUpperCase(), source: { unitId: from, port: sourcePort }, target: { unitId: to, port: targetPort }, waypoints: [] });
  const mw = .5 * compounds.Methane.mw + .3 * compounds.Ethane.mw + .2 * compounds.Propane.mw;
  const fractions = { Methane: .5 * compounds.Methane.mw / mw, Ethane: .3 * compounds.Ethane.mw / mw, Propane: .2 * compounds.Propane.mw / mw };
  unit('f-101', 'feed', 100, 300, { temperatureK: 220, pressurePa: 2000000, massFlowKgPerS: 1, massFractions: fractions });
  if (name === 'browser-train') {
    project.name = 'Hydrocarbon thermal train · 10 equipment blocks';
    const stages = [230, 240, 250, 260, 270, 280, 290, 280];
    let previous = 'f-101';
    stages.forEach((temperature, index) => {
      const id = `e-${101 + index}`;
      unit(id, 'heater', 280 + index % 4 * 230, index < 4 ? 240 : 500, { mode: 'outlet_temperature', outletTemperatureK: temperature, pressureDropPa: 10000 });
      connect(`s-${101 + index}`, previous, 'out', id, 'in'); previous = id;
    });
    unit('v-101', 'valve', 280, 760, { mode: 'outlet_pressure', outletPressurePa: 1000000 });
    connect('s-109', previous, 'out', 'v-101', 'in');
    unit('d-101', 'flash', 550, 760, { mode: 'equilibrium' }); connect('s-110', 'v-101', 'out', 'd-101', 'in');
    unit('p-vapor', 'product', 820, 680); unit('p-liquid', 'product', 820, 850);
    connect('s-111', 'd-101', 'vapor', 'p-vapor', 'in'); connect('s-112', 'd-101', 'liquid', 'p-liquid', 'in');
  } else {
    unit('d-101', 'flash', 420, 300, { mode: 'equilibrium' }); unit('p-vapor', 'product', 740, 180); unit('p-liquid', 'product', 740, 430);
    connect('s-101', 'f-101', 'out', 'd-101', 'in'); connect('s-102', 'd-101', 'vapor', 'p-vapor', 'in'); connect('s-103', 'd-101', 'liquid', 'p-liquid', 'in');
  }
  return project;
}
