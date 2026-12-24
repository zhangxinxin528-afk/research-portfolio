import {parameters} from './inputs.js';
import {material} from './material.js';
import {energy} from './energy.js';
import {economy,utilities} from './utilities.js';
import {checkFinite} from './math.js';
// Water-outlet comparator from the archived study's reference design.
const referenceAcetone=558.0365604370937;
export function solve(route,change={}){
  const p=parameters(change),m=material(route,p),e=energy(route,p,m);
  const u=utilities(route,p,m,e),v={...m.values,...u.values},eco=economy(p,v);
  const warnings=[...e.warnings];
  if(v.productAcid>50) warnings.push({code:'acid',value:v.productAcid});
  if(route==='ASC'&&v.wastewater>referenceAcetone) warnings.push({code:'water',value:v.wastewater});
  if(route==='ASC'&&Math.abs(v.wastewater-referenceAcetone)<=1.2) warnings.push({code:'near',value:v.wastewater});
  if(route==='ASC'&&p.solventFit==='joint'&&m.columns.RECOV.bottom>87.45) warnings.push({code:'fit',value:m.columns.RECOV.bottom});
  for(const {key,points} of m.screens) if(key!=='MOTHER'&&points.some(r=>r.maxSI>0))warnings.push({code:'si',id:key,value:Math.max(...points.map(r=>r.maxSI))});
  return checkFinite({route,p,values:{...v,...eco.values},costs:eco.costs,m,e,u,warnings});
}
export function compare(p){
  const asc=solve('ASC',p),mvr=solve('MVR',p),a=asc.values,b=mvr.values;
  const gap=b.net-a.net,den=b.purgeNi-a.purgeNi;
  return {asc,mvr,gap,breakEven:Math.abs(den)>1e-9?asc.p.credit+gap/den:null};
}
