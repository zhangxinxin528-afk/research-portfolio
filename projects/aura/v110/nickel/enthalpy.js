// Enthalpies in kW relative to ideal solvent vapors and fully dissociated
// sulfate inventories at 298.15 K. The solid datum uses that same basis.
import {MW,metals,formula,salts,vec,sub,total,mol} from './chemistry.js';
import {bubble,liquid,dilute,inventory,vaporH,T0,waterVol,acVol} from './fluid.js';
import {root,requireState,clip} from './math.js';
import {columnFeedP} from './inputs.js';
export const volatileMoles=s=>s.WATER/MW.WATER+s.ACETONE/MW.ACETONE;
export const acMoleFraction=s=>s.ACETONE/MW.ACETONE/volatileMoles(s);
function solidH(t){
  const T=t+273.15;
  return -2683817+54000+909270+6*57800*4.1868+69.435*(T-T0)+.4335*(T*T-T0*T0);
}
export function hLiquid(s,t,P,p){
  const n=volatileMoles(s);
  requireState(n>1e-14||total(s)-s.HEX<1e-9,'A dissolved stream is missing its solvent.');
  const h=n>1e-14?n*liquid(t+273.15,P,acMoleFraction(s),dilute(inventory(s),n),p.solventFit).hL:0;
  return (h+s.HEX/MW.HEX*solidH(t))/3600;
}
export function hVapor(s,t,P) {
  return volatileMoles(s)*vaporH(t+273.15,P,acMoleFraction(s))/3600;
}
export function volumeL(s,t) {
  // m³/h, additive solvent and apparent solute volumes. Only used for pump work.
  const T=t+273.15;
  let v=s.WATER/MW.WATER*waterVol(T)+s.ACETONE/MW.ACETONE*acVol(T);
  v+=s.HEX/2.07+s.H2SO4/MW.H2SO4*40;
  for(const e of metals)v+=s[salts[e]]/MW[salts[e]]*formula[salts[e]][e]*(-5);
  requireState(v>0,'Nonpositive pump suction volume.');
  return v*.001;
}
export function pump(s,t,from,to,p) {
  const kw=volumeL(s,t)*(to-from)*100/3600/p.pumpEff;
  requireState(kw>=0,'Pump outlet pressure must exceed the suction pressure.');
  return {gasKW:kw,shaftKW:kw,electricKW:kw/p.motor};
}
export function liquidTemperature(s,H,P,p,guess=30){
  let t=guess;
  for(let i=0;i<9;i++){
    const err=hLiquid(s,t,P,p)-H;
    if(Math.abs(err)<1e-9*Math.max(1,p.rate/1000))return t;
    const gradient=(hLiquid(s,t+.01,P,p)-hLiquid(s,t-.01,P,p))/.02;
    t=clip(t-err/gradient,.1,142);
  }
  throw new Error('Liquid enthalpy inversion failed.');
}
// Feed conditioning is evaluated within the column recycle solve. The
// desolventizer condensate is returned cold to the combined filter liquors.
export function recoveryFeed(s,p){
  const hf=hLiquid(s.FILTRATE,25,1.01325,p)+hLiquid(s.WASHLIQ,25,1.01325,p)+
    hLiquid(s.OFFLIQ,5,.14,p)+pump(s.OFFLIQ,5,.14,1.01325,p).gasKW;
  const t=liquidTemperature(s.RECFEED,hf,1.01325,p,25);
  const out=columnFeedP(p);
  const pumped=hLiquid(s.COLFEED,t,1.01325,p)+pump(s.COLFEED,t,1.01325,out,p).gasKW;
  return liquidTemperature(s.COLFEED,pumped,out,p,t)+273.15;
}
// Equilibrium at fixed vapor molar flow. The involatile solutes stay in
// the liquid; binary vapor equilibrium and enthalpy use the same RK model.
export function atVapor(s,P,V,p,guess){
  const n=volatileMoles(s),L=n-V, a=s.ACETONE/MW.ACETONE;
  requireState(V>=0 && L>0,'Vapor fraction left no solvent.');
  const inv=dilute(inventory(s),L);
  let eq,T=guess;
  const f=x=>{
    eq=bubble(P,x,inv,p.solventFit,T);T=eq.T;
    return L*x+V*eq.y-a;
  };
  if(V===0||a===0) f(a/n);
  else{
    let l=Math.max(0,(a-V)/L),h=Math.min(1,a/L),b=f(l),c=f(h);
    for(let i=0;i<58;i++){
      const test=(l*c-h*b)/(c-b);
      const x=i%7===6?(l+h)/2:clip(test,l,h),d=f(x);
      if(Math.abs(d)<1e-11*n)break;
      if(d<0){l=x;b=d;}else{h=x;c=d;}
    }
    requireState(Math.abs(L*eq.x+V*eq.y-a)<1e-8*n,'Phase split failed to close.');
  }
  const t=eq.T-273.15, H=(L*eq.hL+V*eq.hV+s.HEX/MW.HEX*solidH(t))/3600;
  return {T:t,P,H,vf:V/mol(s),x:eq.x,y:eq.y};
}
export function partial(s,P,H,p,maxV){
  let a=atVapor(s,P,0,p), b=atVapor(s,P,maxV,p);
  if(H<a.H)return {T:liquidTemperature(s,H,P,p,a.T),P,H,vf:0};
  requireState(H<b.H+1e-7,'Heat duty exceeds the two-phase interval.');
  for(let i=0;i<24;i++){
    const k=(H-a.H)/(b.H-a.H),guess=a.T+k*(b.T-a.T);
    const mid=atVapor(s,P,(a.vf+k*(b.vf-a.vf))*mol(s),p,guess+273.15);
    if(Math.abs(mid.H-H)<1e-7*Math.max(1,p.rate/1000))return mid;
    if(mid.H<H)a=mid;else b=mid;
  }
  throw new Error('Pressure–enthalpy flash did not converge.');
}
