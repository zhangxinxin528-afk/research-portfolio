import { d2,add,mul,pow,div,sum } from './thermal-derivatives.js';
import { naclArcherData,naclArcherSource } from './nacl-archer-source.js';
import { liquidWaterDerivatives,waterDielectric } from './water-dielectric.js';
import { naclCaloric } from './nacl-caloric.js';
import { createPressureBinarySaltCaloric } from './binary-salt-pressure.js';

export const naclPressureSource={...naclArcherSource,
  label:'Archer 1992 pressure caloric NaCl; IF97 water substitution',
  pressureEquations:[1,2,22,37],
  volumeCorrection:{factor:1000,url:'https://doi.org/10.1021/jp108992a',location:'Clegg & Wexler 2011, reference 61',
    pressureBasisPa:100e6,pressureBasisStatus:'Independent correction of the printed Eq. 37 pressure scaling, inferred from all six primary Table 8 standard-volume controls; not claimed as a located published erratum. All other Archer parameter pressure bases remain 1 MPa.'},
  range:{temperatureK:[298.15,370],pressurePa:[10000,100000],molalityMolPerKgWater:[0,8]},
  liquidReference:'IF97 region 1 is analytically continued below pure-water saturation; this is a metastable liquid standard-state approximation, not the stable pure-water phase.',
  solids:'Anhydrous halite only. Printed Eq. 1 density and constant 4.2e-5/MPa isothermal compressibility; pressure corrections limited to 10–100 kPa.'};
const b=[1.73695617448715,.966200843424027,5.65834170020827,5.29304128387387,-11.4549171718081,.139613287266584,-8.04750349624935,.18961464616723];
// Eq. 37 with the published factor-1000 correction; return m³ per mol of salt in a 6 mol/kg reference solution.
export function referenceVolumeDerivatives(tK,pPa) {
  const t=d2(tK,1),p=pPa/100e6;
  return mul(.001,sum([.1*b[0],mul(b[1]/30000,t),mul(b[2]*1e-7*(p+.1)**1.5/300,t),
    mul(b[3]*1e-3/300**3,pow(t,3)),b[4]*1e-3*p,mul(b[5]*p/3000,t),
    mul(b[6]*1e-3*p/300**2,pow(t,2)),mul(b[7]*1e-3*p*p/300,t)]));
}
export function referencePressureGibbs(tK,pPa) {
  const t=d2(tK,1),p=pPa/100e6,r=.001,dp=p-r,linear=(p*p-r*r)/2;
  return mul(100000,sum([.1*b[0]*dp,mul(b[1]*dp/30000,t),
    mul(b[2]*1e-7*((p+.1)**2.5-(r+.1)**2.5)*2/(5*300),t),
    mul(b[3]*1e-3*dp/300**3,pow(t,3)),b[4]*1e-3*linear,
    mul(b[5]*linear/3000,t),mul(b[6]*1e-3*linear/300**2,pow(t,2)),
    mul(b[7]*1e-3*(p**3-r**3)/(3*300),t)]));
}
export function haliteVolumeDerivatives(tK) {
  const dt=add(d2(tK,1),-273.15),rho=sum([2.168,mul(-1.267e-4,dt),mul(1.754e-7,pow(dt,2))]);
  return div(naclArcherData.saltMolarMassKg,mul(1000,rho));
}
export function solidPressureGibbs(tK,pPa) {
  const k=4.2e-5,dp=pPa/1e6-.1;
  return mul(-1e6*Math.expm1(-k*dp)/k,haliteVolumeDerivatives(tK));
}
const model={data:naclArcherData,...naclArcherData,source:naclPressureSource,
  water:liquidWaterDerivatives,aPhi:(t,p)=>waterDielectric(t,p).aPhi};
export const naclPressureCaloric=createPressureBinarySaltCaloric(model,naclCaloric,
  {referencePressureGibbs,solidPressureGibbs,source:naclPressureSource});
