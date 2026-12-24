import { binaryModifiedPitzer,saturationActivitySlope } from './modified-pitzer.js';
import { integrate16 } from './thermal-derivatives.js';

function naturalSpline(knots) {
  const n = knots.length, second = Array(n).fill(0), rhs = Array(n).fill(0), diag = Array(n).fill(0);
  for (let i=1;i<n-1;i++) {
    const left=knots[i][0]-knots[i-1][0], right=knots[i+1][0]-knots[i][0];
    const factor=left/(diag[i-1] || 1);
    diag[i]=2*(left+right)-(i>1 ? factor*(knots[i][0]-knots[i-1][0]) : 0);
    rhs[i]=6*((knots[i+1][1]-knots[i][1])/right-(knots[i][1]-knots[i-1][1])/left)-(i>1 ? factor*rhs[i-1] : 0);
  }
  for(let i=n-2;i>=1;i--) second[i]=(rhs[i]-(knots[i+1][0]-knots[i][0])*second[i+1])/diag[i];
  return t=> {
    const index=knots.findIndex(point=>point[0]>t)-1, i=index<0 ? n-2 : index;
    const h=knots[i+1][0]-knots[i][0], a=(knots[i+1][0]-t)/h, b=(t-knots[i][0])/h;
    return a*knots[i][1]+b*knots[i+1][1]+((a**3-a)*second[i]+(b**3-b)*second[i+1])*h*h/6;
  };
}

// Complete binary solution enthalpy, Cp and halite equilibrium from one Gibbs convention.
// model.water supplies an analytic Gibbs function and its pure-water H/Cp.
export function createBinarySaltCaloric(model) {
  const d=model.data, p=d.referencePressurePa, tr=d.referenceTemperatureK, mr=d.referenceMolality;
  const f=naturalSpline(d.solidCpKnots), cache=new Map();
  const excess=(t,m)=>binaryModifiedPitzer(model,t,p,m);
  const solidCp=t=>(t/(f(t)+.25*t))**3;
  const soluteCp=t=> {
    const b=d.referenceCpCoefficients, u=t/300;
    const referenceCp=1000*mr*(b[0]+b[1]*u+b[2]*u*u+b[3]*100/t);
    return (referenceCp-model.water(t,p).heatCapacityJPerKgK-excess(t,mr).excessHeatCapacityJPerKgWaterK)/mr;
  };
  function standard(t) {
    if(cache.has(t)) return cache.get(t);
    const deltaS=d.referenceSoluteEntropyJPerMolK-d.referenceSolidEntropyJPerMolK;
    const deltaH=d.referenceGibbsDissolutionJPerMol+tr*deltaS;
    const hSolid=integrate16(solidCp,tr,t), sSolid=d.referenceSolidEntropyJPerMolK+integrate16(x=>solidCp(x)/x,tr,t);
    const hSolute=deltaH+integrate16(soluteCp,tr,t), sSolute=d.referenceSoluteEntropyJPerMolK+integrate16(x=>soluteCp(x)/x,tr,t);
    const value={ solid:{enthalpyJPerMol:hSolid,entropyJPerMolK:sSolid,heatCapacityJPerMolK:solidCp(t)},
      solute:{enthalpyJPerMol:hSolute,entropyJPerMolK:sSolute,heatCapacityJPerMolK:soluteCp(t)} };
    value.gibbsDissolutionJPerMol=hSolute-t*sSolute-hSolid+t*sSolid;
    value.logSolubilityProduct=-value.gibbsDissolutionJPerMol/(d.gasConstant*t);
    cache.set(t,value); return value;
  }
  function assertRange(t,pressure,m) {
    const r=model.source.range;
    if(!(t>=r.temperatureK[0] && t<=r.temperatureK[1] && pressure===p && m>=0 && m<=r.molalityMolPerKgWater[1]))
      throw new Error('Binary salt caloric state lies outside its source-qualified temperature, pressure or molality range.');
  }
  function properties({temperatureK,pressurePa=p,waterKg,saltMol,solidSaltMol=0}) {
    const m=saltMol/waterKg, t=temperatureK; assertRange(t,pressurePa,m);
    if(!(waterKg>0 && saltMol>=0 && solidSaltMol>=0)) throw new Error('Binary aqueous caloric state requires positive water and nonnegative dissolved/solid salt.');
    const mix=excess(t,m), std=standard(t), water=model.water(t,p);
    const ideal=m===0?0:2*saltMol*(Math.log(m)-1);
    const waterH=waterKg*water.enthalpyJPerKg, soluteH=saltMol*std.solute.enthalpyJPerMol,
      excessH=waterKg*mix.excessEnthalpyJPerKgWater, solidH=solidSaltMol*std.solid.enthalpyJPerMol;
    return {...mix,waterKg,saltMol,solidSaltMol,
      enthalpyJ:waterH+soluteH+excessH+solidH,
      heatCapacityJPerK:waterKg*(water.heatCapacityJPerKgK+mix.excessHeatCapacityJPerKgWaterK)+
        saltMol*std.solute.heatCapacityJPerMolK+solidSaltMol*std.solid.heatCapacityJPerMolK,
      gibbsJ:waterKg*water.gibbs[0]+saltMol*(std.solute.enthalpyJPerMol-t*std.solute.entropyJPerMolK)+
        d.gasConstant*t*(ideal+waterKg*mix.dimensionlessExcessGibbsPerKgWater)+
        solidSaltMol*(std.solid.enthalpyJPerMol-t*std.solid.entropyJPerMolK),
      enthalpyContributionsJ:{water:waterH,standardDissolvedSalt:soluteH,solutionExcess:excessH,halite:solidH},
      solubilityProduct:Math.exp(std.logSolubilityProduct),logSolubilityProduct:std.logSolubilityProduct,
      saturationIndex:saltMol===0?-Infinity:(2*(Math.log(m)+mix.logMeanActivityCoefficient)-std.logSolubilityProduct)/Math.LN10,
      standard:std, source:model.source, withinRange:true,
      reference:'IF97 water; anhydrous salt enthalpy zero at 298.15 K; source dissolution enthalpy and entropy anchor.'};
  }
  function saturationMolality(t) {
    assertRange(t,p,0); const target=standard(t).logSolubilityProduct;
    let low=1e-12, high=model.source.range.molalityMolPerKgWater[1];
    const residual=m=>2*(Math.log(m)+excess(t,m).logMeanActivityCoefficient)-target;
    if(!(residual(high)>0)) throw new Error('Halite solubility root exceeds the qualified molality range.');
    for(let i=0;i<56;i++) { const middle=(low+high)/2; if(residual(middle)>0) high=middle; else low=middle; }
    return (low+high)/2;
  }
  function equilibrate({temperatureK,pressurePa=p,waterKg,totalSaltMol}) {
    if(!(waterKg>0 && totalSaltMol>=0)) throw new Error('Equilibrium requires positive aqueous water and nonnegative total salt.');
    const saltMol=Math.min(totalSaltMol,waterKg*saturationMolality(temperatureK));
    const state=properties({temperatureK,pressurePa,waterKg,saltMol,solidSaltMol:totalSaltMol-saltMol});
    state.fixedCompositionHeatCapacityJPerK=state.heatCapacityJPerK;
    if(state.solidSaltMol>0) {
      const reactionH=state.standard.solute.enthalpyJPerMol-state.standard.solid.enthalpyJPerMol-
        2*d.gasConstant*temperatureK**2*state.logMeanActivityTemperatureDerivatives[1];
      const slope=saturationActivitySlope(model,temperatureK,p,state.molalityMolPerKgWater);
      state.equilibriumHeatCapacityJPerK=state.heatCapacityJPerK+waterKg*reactionH**2/(d.gasConstant*temperatureK**2*slope);
      state.solubilityTemperatureSlopeMolPerKgK=reactionH/(d.gasConstant*temperatureK**2*slope);
    } else state.equilibriumHeatCapacityJPerK=state.heatCapacityJPerK;
    return state;
  }
  return {properties,equilibrate,saturationMolality,standard,solidCp,soluteCp,source:model.source};
}
