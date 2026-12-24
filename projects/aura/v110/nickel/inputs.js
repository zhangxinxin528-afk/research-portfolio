import {requireState} from './math.js';
// Single source for the browser form, batch studies and JSON validation.
// UI percentages are converted to and from fractions only at the UI boundary.
export const defaults=Object.freeze({
  rate:1000,Ni:4544,Co:104,Mg:20,Na:3,Fe:83,Al:13,Mn:8,Zn:11,acid:.1,density:1.020,
  capture:.995,hold:.20,moisture:.0005,solventResidue:.0001,
  endpoint:700,pre:.75,acPurge:.5,ratio:1.343073804361346,blend:.95,
  acContacts:1,acDisplace:.9905,acLoss:.02,acWash:.60,guard:.000004692293606469136,
  evapVF:.5929240706,primary:.994955933934277,secondary:.95,secondaryPurity:.90,columns:2,primaryRR:.02774937525,
  solventFit:'joint',primaryP:1.01325,secondaryP:.6,preP:.5,evapP:.5,
  preOut:.86,recycleOut:1,preCond:60,evapTrim:50,
  waterAcid:6.224,waterNi:.934,waterSLE:'specified',waterPurge:.50,
  waterLoss:.01,waterDisplace:.98,waterContacts:2,waterWash:.40,bulkNi:.50,
  bulkSpec:'molal',bulkVF:.84199957715,bulkT:75,bulkLift:10,bulkOut:.6,pressureSpec:'fixed',finOut:.058,layout:'dual',
  isoEff:.75,mechEff:.95,motor:.95,pumpEff:.75,approach:10,carnot:.35,midP:.03377046614,
  nickelPrice:10,solventPrice:.9,heatPrice:8,electricPrice:.10,coolingPrice:.2,credit:0,purgeFee:0,hours:8000
});
export const domains={
  rate:[1,100000],Ni:[1000,12000],Co:[0,1000],Mg:[0,1000],Na:[0,1000],Fe:[0,1000],Al:[0,1000],Mn:[0,1000],Zn:[0,1000],
  acid:[.01,.26],density:[1,1.2],capture:[.93,1],hold:[.05,.5],moisture:[0,.01],solventResidue:[0,.002],
  endpoint:[100,3000],pre:[.45,.89],acPurge:[.2,.95],ratio:[.8,1.65],blend:[.85,.98],
  acContacts:[1,2],acDisplace:[.7,1],acLoss:[0,.07],acWash:[.15,1.5],guard:[0,.001],
  evapVF:[.2,.83],primary:[.97,.99999],secondary:[.50,.995],secondaryPurity:[.60,.95],columns:[1,2],primaryRR:[.003,.25],solventFit:['joint','legacy'],
  primaryP:[.75,1.3],secondaryP:[.4,1],preP:[.30,.65],evapP:[.3,.65],preOut:[.5,1.5],recycleOut:[.65,1.8],preCond:[40,85],evapTrim:[0,300],
  waterAcid:[1.101,6.224],waterNi:[.3,2.4],waterSLE:['specified','T1','T5'],waterPurge:[.10,1],
  waterLoss:[0,.05],waterDisplace:[.75,1],waterContacts:[1,3],waterWash:[.1,1.2],bulkNi:[.12,2.75],bulkSpec:['molal','vapor'],bulkVF:[.40,.99],bulkT:[70,85],bulkLift:[5,16],bulkOut:[.45,1.15],pressureSpec:['fixed','lift'],finOut:[.045,.1],layout:['dual','warm'],
  isoEff:[.4,1],mechEff:[.5,1],motor:[.5,1],pumpEff:[.4,1],approach:[5,15],carnot:[.1,.8],midP:[.025,.055],
  nickelPrice:[0,100],solventPrice:[0,10],heatPrice:[0,100],electricPrice:[0,2],coolingPrice:[0,20],credit:[0,100],purgeFee:[0,2000],hours:[1,8760]
};
// Preserve the base pump setting unless the stage-12 pressure requires an
// increase. The minimum spare head in this calculation is 0.01 bar.
export const columnFeedP=p=>Math.max(1.2,p.primaryP+11*.005+.01);
export function parameters(change={}){
  requireState(change && typeof change==='object' && !Array.isArray(change),'Expected a parameter object.');
  for (const k of Object.keys(change)) requireState(Object.hasOwn(defaults,k),'Unsupported field: '+k);
  const p={...defaults,...change};
  for (const [k,v] of Object.entries(p)) {
    const d=domains[k];
    if(typeof d[0]==='string') requireState(d.includes(v),'Unknown option for '+k);
    else requireState(Number.isFinite(v)&&v>=d[0]&&v<=d[1]&&(!['acContacts','waterContacts','columns'].includes(k)||Number.isInteger(v)),
      k+' ∉ ['+d.join(', ')+']');
  }
  return p;
}
