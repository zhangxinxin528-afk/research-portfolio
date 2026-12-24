import { d2,add,mul } from './thermal-derivatives.js';
import { binaryModifiedPitzer,saturationActivitySlope } from './modified-pitzer.js';

const thermalAt=(g,t)=>({gibbs:g,enthalpyJPerMol:g[0]-t*g[1],entropyJPerMolK:-g[1],heatCapacityJPerMolK:-t*g[2]});
const gibbs=(state,t)=>[state.enthalpyJPerMol-t*state.entropyJPerMolK,-state.entropyJPerMolK,-state.heatCapacityJPerMolK/t];

// Pressure dependence of the complete binary solution comes from its source-qualified
// reference-solution volume integral. All temperature derivatives use the same Gibbs function.
export function createPressureBinarySaltCaloric(model,referenceCaloric,provider) {
  const d=model.data,pr=d.referencePressurePa,mr=d.referenceMolality,R=d.gasConstant;
  const standards=new Map(),saturations=new Map();
  const excess=(t,p,m)=>binaryModifiedPitzer(model,t,p,m);
  function standard(t,p) {
    const key=`${t}/${p}`;if(standards.has(key))return standards.get(key);
    const ref=referenceCaloric.standard(t),waterDelta=add(model.water(t,p).gibbs,mul(-1,model.water(t,pr).gibbs));
    const excessDelta=add(excess(t,p,mr).gibbsTemperatureDerivatives,mul(-1,excess(t,pr,mr).gibbsTemperatureDerivatives));
    // G(solute,p)-G(solute,pr) = integral V(reference)/nr dp - delta G(water)/nr - delta G(excess)/nr.
    const soluteCorrection=add(provider.referencePressureGibbs(t,p),mul(-1/mr,add(waterDelta,mul(R,mul(d2(t,1),excessDelta)))));
    const solute=thermalAt(add(gibbs(ref.solute,t),soluteCorrection),t),solid=thermalAt(add(gibbs(ref.solid,t),provider.solidPressureGibbs(t,p)),t);
    const value={solute,solid,gibbsDissolutionJPerMol:solute.gibbs[0]-solid.gibbs[0],logSolubilityProduct:-(solute.gibbs[0]-solid.gibbs[0])/(R*t)};
    standards.set(key,value);return value;
  }
  function assertRange(t,p,m) {
    const r=provider.source.range;
    if(!(t>=r.temperatureK[0]&&t<=r.temperatureK[1]&&p>=r.pressurePa[0]&&p<=r.pressurePa[1]&&m>=0&&m<=r.molalityMolPerKgWater[1]))
      throw new Error('Binary salt pressure caloric state is outside its separately qualified range.');
  }
  function properties({temperatureK:t,pressurePa:p,waterKg,saltMol,solidSaltMol=0}) {
    const m=saltMol/waterKg;assertRange(t,p,m);
    if(!(waterKg>0&&saltMol>=0&&solidSaltMol>=0))throw new Error('Aqueous properties require positive liquid water and nonnegative salt amounts.');
    const mix=excess(t,p,m),std=standard(t,p),water=model.water(t,p),ideal=m===0?0:2*saltMol*(Math.log(m)-1);
    const g=add(mul(waterKg,water.gibbs),add(mul(saltMol,std.solute.gibbs),
      add(mul(R,mul(d2(t,1),add(ideal,mul(waterKg,mix.gibbsTemperatureDerivatives)))),mul(solidSaltMol,std.solid.gibbs))));
    return {...mix,waterKg,saltMol,solidSaltMol,gibbsJ:g[0],gibbsTemperatureDerivatives:g,
      enthalpyJ:g[0]-t*g[1],heatCapacityJPerK:-t*g[2],entropyJPerK:-g[1],standard:std,
      solubilityProduct:Math.exp(std.logSolubilityProduct),logSolubilityProduct:std.logSolubilityProduct,
      saturationIndex:saltMol===0?-Infinity:(2*(Math.log(m)+mix.logMeanActivityCoefficient)-std.logSolubilityProduct)/Math.LN10,
      waterChemicalPotentialJPerKg:water.gibbs[0]+R*t*Math.log(mix.waterActivity)/d.waterMolarMassKg,
      source:provider.source,withinRange:true};
  }
  function saturationMolality(t,p) {
    const key=`${t}/${p}`;if(saturations.has(key))return saturations.get(key);
    assertRange(t,p,0);const target=standard(t,p).logSolubilityProduct;
    const residual=m=>2*(Math.log(m)+excess(t,p,m).logMeanActivityCoefficient)-target;
    let lo=1e-12,hi=provider.source.range.molalityMolPerKgWater[1];
    if(!(residual(hi)>0))throw new Error('Halite solubility exceeds the pressure model molality range.');
    for(let i=0;i<55;i++){const mid=(lo+hi)/2;if(residual(mid)>0)hi=mid;else lo=mid;}
    const value=(lo+hi)/2;saturations.set(key,value);return value;
  }
  function equilibrate({temperatureK:t,pressurePa:p,waterKg,totalSaltMol}) {
    const saltMol=Math.min(totalSaltMol,waterKg*saturationMolality(t,p));
    const state=properties({temperatureK:t,pressurePa:p,waterKg,saltMol,solidSaltMol:totalSaltMol-saltMol});
    if(state.solidSaltMol>0){const reactionH=state.standard.solute.enthalpyJPerMol-state.standard.solid.enthalpyJPerMol-
      2*R*t*t*state.logMeanActivityTemperatureDerivatives[1],slope=saturationActivitySlope(model,t,p,state.molalityMolPerKgWater);
      state.equilibriumHeatCapacityJPerK=state.heatCapacityJPerK+waterKg*reactionH**2/(R*t*t*slope);
    }else state.equilibriumHeatCapacityJPerK=state.heatCapacityJPerK;
    return state;
  }
  return {properties,equilibrate,standard,saturationMolality,source:provider.source};
}
