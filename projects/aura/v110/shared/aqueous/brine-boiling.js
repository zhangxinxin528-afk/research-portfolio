import { liquidWaterDerivatives,vaporWaterDerivatives } from './water-dielectric.js';

// A single equilibrium vessel pressure applies to the mother liquor, crystals and pure H2O vapor.
// The caller supplies a complete pressure-aware source-qualified binary-salt caloric model.
export function createBrineBoiling(caloric) {
  function boilingState({pressurePa,waterKg,totalSaltMol}) {
    if(!(waterKg>0&&totalSaltMol>0))throw new Error('Brine boiling requires nonzero salt and remaining liquid water; use the pure-water unit or dryer for other endpoints.');
    const r=caloric.source.range;
    const evaluate=temperatureK=>{
      const brine=caloric.equilibrate({temperatureK,pressurePa,waterKg,totalSaltMol});
      const vapor=vaporWaterDerivatives(temperatureK,pressurePa);
      return {temperatureK,pressurePa,brine,vapor,
        residualJPerKg:brine.waterChemicalPotentialJPerKg-vapor.gibbs[0]};
    };
    let lo=r.temperatureK[0],hi=r.temperatureK[1],a=evaluate(lo),b=evaluate(hi);
    if(!(a.residualJPerKg<=0&&b.residualJPerKg>=0))throw new Error('Ordinary brine boiling root is outside the qualified temperature range; atmospheric boiling is not supported by this 370 K model.');
    for(let i=0;i<48;i++){const m=(lo+hi)/2,value=evaluate(m);if(value.residualJPerKg>0)hi=m;else lo=m;}
    const value=evaluate((lo+hi)/2);
    // Pure water is a metastable liquid reference here, while the exported vapor is the stable vapor branch.
    const pureDifference=liquidWaterDerivatives(value.temperatureK,pressurePa).gibbs[0]-value.vapor.gibbs[0];
    if(!(pureDifference>=0))throw new Error('The ordinary brine boiling root does not lie in the stable vapor range.');
    return value;
  }
  function calculate(request) {
    const {inlet,pressurePa,waterRemovalKg,dutyJ,basisTimeS}=request;
    if((waterRemovalKg===undefined)===(dutyJ===undefined))throw new Error('Specify exactly one of waterRemovalKg or dutyJ.');
    const feed=caloric.equilibrate({...inlet,totalSaltMol:inlet.totalSaltMol});
    const evaluate=removed=>{
      if(!(removed>=0&&removed<inlet.waterKg))throw new Error('Ordinary brine evaporation requires 0 <= removed water < inlet liquid water; the fully dry endpoint uses a separate dryer.');
      const state=boilingState({pressurePa,waterKg:inlet.waterKg-removed,totalSaltMol:inlet.totalSaltMol});
      const outputH=state.brine.enthalpyJ+removed*state.vapor.enthalpyJPerKg;
      return {...state,waterRemovalKg:removed,inletEnthalpyJ:feed.enthalpyJ,outletEnthalpyJ:outputH,dutyJ:outputH-feed.enthalpyJ};
    };
    let value;
    if(waterRemovalKg!==undefined)value=evaluate(waterRemovalKg);
    else {
      let lo=0,hi=inlet.waterKg*(1-1e-10),a=evaluate(lo),b=evaluate(hi);
      if(!(dutyJ>=a.dutyJ&&dutyJ<=b.dutyJ))throw new Error('Heat duty is outside the qualified boiling liquid/vapor amount range.');
      for(let i=0;i<43;i++){const mid=(lo+hi)/2,c=evaluate(mid);if(c.dutyJ>dutyJ)hi=mid;else lo=mid;}
      value=evaluate((lo+hi)/2);
    }
    const duty=dutyJ===undefined?value.dutyJ:dutyJ;
    const checks=[
      {name:'Water mass',residual:inlet.waterKg-value.brine.waterKg-value.waterRemovalKg,bound:1e-12*Math.max(1,inlet.waterKg)},
      {name:'Salt material',residual:inlet.totalSaltMol-value.brine.saltMol-value.brine.solidSaltMol,bound:1e-12*Math.max(1,inlet.totalSaltMol)},
      {name:'Same-pressure water chemical potential',residual:value.residualJPerKg,bound:1e-6},
      {name:'Halite complementarity',residual:value.brine.solidSaltMol>0?value.brine.saturationIndex:Math.max(0,value.brine.saturationIndex),bound:1e-11},
      {name:'Complete energy',residual:value.outletEnthalpyJ-value.inletEnthalpyJ-duty,bound:1e-9*Math.max(1,Math.abs(value.outletEnthalpyJ),Math.abs(value.inletEnthalpyJ))}
    ].map(c=>({...c,pass:Math.abs(c.residual)<=c.bound}));
    return {kind:'nacl-vacuum-boiling',status:checks.every(c=>c.pass)?'PASS':'FAIL',temperatureK:value.temperatureK,pressurePa,
      product:{liquidWaterKg:value.brine.waterKg,dissolvedSaltMol:value.brine.saltMol,solidSaltMol:value.brine.solidSaltMol},
      vapor:{species:'H2O',massKg:value.waterRemovalKg,pressurePa,temperatureK:value.temperatureK},
      inletEnthalpyJ:value.inletEnthalpyJ,outletEnthalpyJ:value.outletEnthalpyJ,dutyJ:duty,
      heatDutyW:basisTimeS===undefined?null:duty/basisTimeS,checks,
      caloric:{feed,motherLiquor:value.brine,vapor:value.vapor},source:caloric.source,
      scope:'Ordinary single-vessel equilibrium vacuum boiling of binary NaCl-water with anhydrous halite, one common pressure and pure H2O vapor. A pressure-aware Archer Gibbs model with an explicitly continued IF97 metastable liquid water standard state. No other salts, entrainment, bound water, dryer kinetics, heat-transfer sizing, atmospheric boiling beyond 370 K or fully dry endpoint.'};
  }
  return {boilingState,calculate};
}
