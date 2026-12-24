// Apparent components, kg/h. Analytical feed salts are neutral formulas.
// Internally hydration is a stoichiometric transfer, not a component split.
import {sum,requireState} from './math.js';
export const AW={Ni:58.6934,Co:58.933195,Fe:55.845,Al:26.9815386,Mg:24.305,Mn:54.938045,Zn:65.38,Na:22.98976928,H:1.00794,O:15.9994,S:32.065,C:12.0107};
export const metals=['Ni','Co','Mg','Na','Fe','Al','Mn','Zn'];
export const charge={Ni:2,Co:2,Fe:3,Al:3,Mg:2,Mn:2,Zn:2,Na:1};
export const salts={Ni:'NiSO4',Co:'CoSO4',Mg:'MgSO4',Na:'Na2SO4',Fe:'Fe2(SO4)3',Al:'Al2(SO4)3',Mn:'MnSO4',Zn:'ZnSO4'};
export const formula={NiSO4:{Ni:1,S:1,O:4},H2SO4:{H:2,S:1,O:4},WATER:{H:2,O:1},ACETONE:{C:3,H:6,O:1},HEX:{Ni:1,S:1,O:10,H:12}};
for(const e of metals.slice(1)){
  const n=charge[e]===2?1:2, k=n*charge[e]/2;
  formula[salts[e]]={[e]:n,S:k,O:4*k};
}
export const MW={NiSO4:154.7536,H2SO4:98.07948,WATER:18.01528,ACETONE:58.08004,HEX:154.7536+6*18.01528,
  CoSO4:154.9968,MgSO4:120.3686,Na2SO4:142.04314,'Fe2(SO4)3':399.8848,'Al2(SO4)3':342.15388,MnSO4:151.00165,ZnSO4:161.4536};
export const ids=['7786814','SULFURIC','WATER','ACETONE','10101970','COSO4','MGSO4','NA2SO4','FE2SO43','AL2SO43','MNSO4','ZNSO4'];
export const comps=Object.keys(MW), fixed=comps.filter(c=>!['HEX','ACETONE','WATER'].includes(c));
export const fn=MW.NiSO4/MW.HEX,fw=1-fn,niHex=AW.Ni/MW.HEX;
export const vec=(defaults={})=>({NiSO4:0,H2SO4:0,WATER:0,ACETONE:0,HEX:0,CoSO4:0,MgSO4:0,Na2SO4:0,'Fe2(SO4)3':0,'Al2(SO4)3':0,MnSO4:0,ZnSO4:0,...defaults});
export function add(...terms) {
  const x=vec();
  for (const t of terms) for(const k of comps) x[k]+=t[k]??0;
  return x;
}
export function mul(x,k){ const y=vec(); for(const c of comps)y[c]=(x[c]??0)*k; return y; }
export const sub=(x,y)=>add(x,mul(y,-1));
export const total=x=>sum(comps.map(c=>x[c]??0));
export const mol=x=>sum(comps.map(c=>(x[c]??0)/MW[c]));
export const asLiquid=kg=>vec({NiSO4:kg*fn,WATER:kg*fw});
export const metal=(x,e='Ni')=>(x[salts[e]]/MW[salts[e]]*formula[salts[e]][e]+(e==='Ni'?x.HEX/MW.HEX:0))*AW[e];
export const element=(x,e)=>sum(comps.map(c=>(x[c]??0)/MW[c]*(formula[c][e]??0)));
export const niMolal=x=>1000*x.NiSO4/MW.NiSO4/x.WATER;
export const acidMolal=x=>1000*x.H2SO4/MW.H2SO4/x.WATER;
export const ppm=(amount,stream)=>1e6*amount/total(stream);
export function recipe(p) {
  const feed=vec({H2SO4:p.acid*MW.H2SO4/1000});
  for (const e of metals) feed[salts[e]]=p[e]*1e-6*MW[salts[e]]/(formula[salts[e]][e]*AW[e]);
  feed.WATER=p.density-total(feed);
  requireState(feed.WATER>0,'Feed density leaves no free water.');
  return mul(feed,1/p.density);
}
// Verify mass and individual elements across any reacting unit or plant.
// For nonreacting devices additionally require every component to close.
export function closure(inputs,outputs,reacts=true){
  const In=add(...inputs), Out=add(...outputs), delta=sub(Out,In), mass=total(delta);
  const elements=Object.fromEntries(Object.keys(AW).map(e=>[e,element(delta,e)]));
  const relative=Math.max(...Object.entries(elements).map(([e,r])=>Math.abs(r)/Math.max(1,element(In,e))));
  const salt=Math.max(...(reacts?fixed.slice(1):comps).map(k=>Math.abs(delta[k])));
  const floor=Math.min(...[...inputs,...outputs].flatMap(x=>comps.map(c=>x[c]??0)));
  return {mass,elements,relative,salt,floor,pass: Math.abs(mass)<1e-5 && relative<2e-8 && salt<1e-5 && floor>=-1e-7};
}
