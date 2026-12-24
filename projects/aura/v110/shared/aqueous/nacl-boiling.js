import {naclPressureCaloric} from './nacl-pressure.js';
import {createBrineBoiling} from './brine-boiling.js';
const engine=createBrineBoiling(naclPressureCaloric);
export function calculateNaclBoiling(request){
  if(request.kind!=='nacl-vacuum-boiling'||request.model!=='NaCl-Archer1992-IF97-pressure-v2')throw new Error('Use the qualified NaCl vacuum boiling model and kind.');
  if(request.basisTimeS!==undefined&&(!(request.basisTimeS>0)||!Number.isFinite(request.basisTimeS)))throw new Error('Supply a finite positive batch-to-flow basis time.');
  const value=engine.calculate(request);
  return {...value,model:request.model,source:{...value.source,experimentalHoldoutVerified:false},
    scope:value.scope+' No independent experimental holdout validation has been completed.'};
}
