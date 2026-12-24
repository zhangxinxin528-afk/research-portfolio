import { naclArcherData, naclArcherSource } from './nacl-archer-source.js';
import { createBinarySaltCaloric } from './binary-salt-caloric.js';
import { liquidWaterDerivatives, waterDielectric } from './water-dielectric.js';

export const naclCaloric = createBinarySaltCaloric({data:naclArcherData,...naclArcherData,source:naclArcherSource,
  water:liquidWaterDerivatives,aPhi:(t,p)=>waterDielectric(t,p).aPhi});
