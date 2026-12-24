import { naclCaloric } from './nacl-caloric.js';
import { naclArcherData } from './nacl-archer-source.js';
import { liquidWaterDerivatives,vaporWaterDerivatives } from './water-dielectric.js';
import { waterSaturationPressure,waterIf97 } from './water-if97.js';
import { solveProcessRoot } from './caloric.js';

// Equal water chemical potentials across an ideal salt-retaining membrane.
// Liquid pressure is 0.1 MPa; vapor pressure is solved, not assumed to equal it.
export function membraneWaterVapor(temperatureK,waterActivity) {
  const chemicalPotentialJPerKg=liquidWaterDerivatives(temperatureK,100000).gibbs[0]+
    naclArcherData.gasConstant*temperatureK/naclArcherData.waterMolarMassKg*Math.log(waterActivity);
  let lower=1,upper=waterSaturationPressure(temperatureK);
  if(vaporWaterDerivatives(temperatureK,upper).gibbs[0]<chemicalPotentialJPerKg)
    throw new Error('This dilute solution requires vapor outside the qualified stable IF97 range at its membrane pressure difference.');
  for(let i=0;i<60;i++) {
    const middle=Math.sqrt(lower*upper);
    if(vaporWaterDerivatives(temperatureK,middle).gibbs[0]>chemicalPotentialJPerKg) upper=middle; else lower=middle;
  }
  const pressurePa=Math.sqrt(lower*upper),caloric=waterIf97(temperatureK,pressurePa,'vapor');
  return {temperatureK,pressurePa,chemicalPotentialJPerKg,
    chemicalPotentialResidualJPerKg:vaporWaterDerivatives(temperatureK,pressurePa).gibbs[0]-chemicalPotentialJPerKg,caloric};
}

export function calculateNaclProcess(request) {
  if(request.dutyJ!==undefined) throw new Error('Use the duty-specification solver to calculate an unknown outlet temperature or water removal.');
  const {kind,inlet,temperatureK,waterRemovalKg=0,basisTimeS}=request;
  const liquidPressurePa=request.liquidPressurePa??100000;
  if(!['nacl-crystallizer','nacl-membrane-evaporator','nacl-wet-salt-dryer'].includes(kind)) throw new Error('Choose a qualified binary NaCl thermal process.');
  if(request.model!=='NaCl-Archer1992-IF97') throw new Error('The selected salt requires a complete qualified caloric model; this source record is NaCl + water only.');
  if(liquidPressurePa!==100000 || (inlet.pressurePa!==undefined && inlet.pressurePa!==100000)) throw new Error('This caloric source record is qualified only at 100000 Pa liquid pressure.');
  if(!(waterRemovalKg>=0 && waterRemovalKg<=inlet.waterKg)) throw new Error('Free-water removal must lie between zero and the inlet water mass.');
  if(kind==='nacl-crystallizer' && waterRemovalKg!==0) throw new Error('Cooling crystallizer has zero vapor-water removal.');
  if(basisTimeS!==undefined && !(basisTimeS>0)) throw new Error('Specify positive batch-to-flow basis time.');
  const feed=naclCaloric.equilibrate(inlet),waterKg=inlet.waterKg-waterRemovalKg;
  if(kind==='nacl-wet-salt-dryer' && !(feed.solidSaltMol>0)) throw new Error('Wet-salt dryer requires existing anhydrous halite crystals with free aqueous water.');
  if(request.nonvolatileSalt!==true || request.noBoundWater!==true) throw new Error('Confirm nonvolatile NaCl and no adsorbed, capillary or hydrate water for this source model.');
  let product,phaseWaterActivity;
  if(waterKg>0) {
    product=naclCaloric.equilibrate({temperatureK,waterKg,totalSaltMol:inlet.totalSaltMol});
    phaseWaterActivity=product.waterActivity;
  } else {
    if(kind!=='nacl-wet-salt-dryer') throw new Error('Fully dry product is available only for the qualified wet anhydrous salt dryer.');
    const limit=naclCaloric.equilibrate({temperatureK,waterKg:1,totalSaltMol:20}),solid=limit.standard.solid;
    product={temperatureK,pressurePa:100000,waterKg:0,saltMol:0,solidSaltMol:inlet.totalSaltMol,
      enthalpyJ:inlet.totalSaltMol*solid.enthalpyJPerMol,heatCapacityJPerK:inlet.totalSaltMol*solid.heatCapacityJPerMolK,
      reference:limit.reference,source:limit.source,withinRange:true,enthalpyContributionsJ:{water:0,standardDissolvedSalt:0,solutionExcess:0,halite:inlet.totalSaltMol*solid.enthalpyJPerMol}};
    phaseWaterActivity=limit.waterActivity;
  }
  const vapor=waterRemovalKg>0?{...membraneWaterVapor(temperatureK,phaseWaterActivity),massKg:waterRemovalKg}:null;
  const vaporEnthalpyJ=vapor?waterRemovalKg*vapor.caloric.enthalpyJPerKg:0;
  const outletEnthalpyJ=product.enthalpyJ+vaporEnthalpyJ,dutyJ=outletEnthalpyJ-feed.enthalpyJ;
  const checks=[
    {name:'NaCl mass including crystal precipitation',residual:product.saltMol+product.solidSaltMol-inlet.totalSaltMol,bound:1e-11*Math.max(1,inlet.totalSaltMol)},
    {name:'Free-water mass',residual:product.waterKg+waterRemovalKg-inlet.waterKg,bound:1e-12*Math.max(1,inlet.waterKg)},
    {name:'Complete solution/crystal/vapor thermal energy',residual:outletEnthalpyJ-feed.enthalpyJ-dutyJ,bound:1e-9*Math.max(1,Math.abs(dutyJ))},
    {name:'Halite complementarity',residual:waterKg===0?0:product.solidSaltMol>0?product.saturationIndex:Math.max(0,product.saturationIndex),bound:1e-11}
  ];
  if(vapor) checks.push({name:'Membrane water chemical-potential equilibrium',residual:vapor.chemicalPotentialResidualJPerKg,bound:1e-7});
  for(const check of checks) check.pass=Number.isFinite(check.residual)&&Math.abs(check.residual)<=check.bound;
  return {kind,status:checks.every(check=>check.pass)?'PASS':'FAIL',model:request.model,temperatureK,pressurePa:100000,
    pressureSpecification:{liquidPressurePa,vaporPressure:'solved from equal water chemical potentials across a salt-retaining membrane'},
    inlet:feed,product,vapor,initialCrystalMol:feed.solidSaltMol,netCrystalMol:product.solidSaltMol-feed.solidSaltMol,
    inletEnthalpyJ:feed.enthalpyJ,productEnthalpyJ:product.enthalpyJ,vaporEnthalpyJ,outletEnthalpyJ,dutyJ,
    heatDutyW:basisTimeS===undefined?null:dutyJ/basisTimeS,checks,source:naclCaloric.source,
    scope:'Binary fully dissociated NaCl + water + anhydrous halite, 298.15–370 K, liquid 0.1 MPa. Equal water chemical potentials across an ideal salt-retaining membrane determine vacuum-side vapor pressure. Total energy includes solution excess enthalpy, dissolution/crystallization and IF97 vapor. Final vapor is conditioned to its reported outlet state. Fully dry endpoint is restricted to wet anhydrous halite with free water. No adsorption, hydrate/capillary water, mixed salts, drying rates, membrane area, residence time or industrial sizing.'};
}

// A duty specifies temperature in the closed crystallizer, or removed free water
// at a specified temperature in the membrane evaporator and wet-salt dryer.
export async function calculateNaclProcessAtDuty(request) {
  const {dutyJ,temperatureBracketK,waterRemovalBracketKg,dutyToleranceJ,...forward}=request;
  if(!Number.isFinite(dutyJ)) throw new Error('Specify a finite batch heat duty in joules.');
  const tolerance=dutyToleranceJ??Math.max(1e-6,Math.abs(dutyJ)*1e-11);
  let bracket,evaluate,unknown;
  if(request.kind==='nacl-crystallizer') {
    if(request.temperatureK!==undefined) throw new Error('Specify either crystallizer outlet temperature or heat duty, not both.');
    bracket=temperatureBracketK??[298.15,370];unknown='temperatureK';
    evaluate=temperatureK=>{
      const result=calculateNaclProcess({...forward,temperatureK});
      return {result,residual:result.dutyJ-dutyJ};
    };
  } else {
    if(request.waterRemovalKg!==undefined) throw new Error('Specify either free-water removal or heat duty, not both.');
    if(!Number.isFinite(request.temperatureK)) throw new Error('A water-removal duty specification requires outlet temperature.');
    const waterKg=request.inlet.waterKg;
    const bounds=waterRemovalBracketKg??(request.kind==='nacl-wet-salt-dryer'?[0,waterKg]:null);
    if(!bounds) throw new Error('Specify a water-removal bracket below the fully dry endpoint for the membrane evaporator.');
    if(!(bounds[0]>=0&&bounds[1]>bounds[0]&&bounds[1]<=waterKg)) throw new Error('The water-removal bracket must be ordered within the inlet free-water mass.');
    // Shift the coordinate to keep the shared root solver positive, including
    // exact zero-removal and fully dry wet-crystal endpoints.
    bracket=bounds.map(amount=>1+amount/waterKg);unknown='waterRemovalKg';
    evaluate=x=>{
      const result=calculateNaclProcess({...forward,waterRemovalKg:(x-1)*waterKg});
      return {result,residual:result.dutyJ-dutyJ};
    };
  }
  const solved=await solveProcessRoot(evaluate,bracket,tolerance),result=solved.result;
  const checks=result.checks.map(check=>check.name==='Complete solution/crystal/vapor thermal energy'?
    {...check,residual:result.outletEnthalpyJ-result.inletEnthalpyJ-dutyJ,bound:tolerance,pass:Math.abs(solved.residual)<=tolerance}:check);
  return {...result,status:checks.every(check=>check.pass)?'PASS':'FAIL',specifiedDutyJ:dutyJ,checks,
    solver:{unknown,bracket:unknown==='temperatureK'?bracket:bracket.map(x=>(x-1)*request.inlet.waterKg),
      evaluations:solved.evaluations,dutyResidualJ:solved.residual,dutyToleranceJ:tolerance}};
}

export async function calculateNaclProcessWithSpecifications(request) {
  if(request.dutyJ!==undefined) return calculateNaclProcessAtDuty(request);
  if(request.kind!=='nacl-crystallizer'&&request.waterRemovalKg===undefined)
    throw new Error('Specify free-water removal or heat duty for this process.');
  return calculateNaclProcess(request);
}
