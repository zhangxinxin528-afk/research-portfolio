// Recovery train. Temperature in K, pressure in bar, energy in J/mol
// (numerically kJ/kmol). RK energies referenced to vapor at 298.15 K.
// Binary pairs follow the two user-supplied acetone/water fits.
import {requireState,root,clip} from './math.js';
import {MW,metals,charge,salts,formula} from './chemistry.js';
import {waterIf97, waterSaturationPressure} from '../shared/aqueous/water-if97.js';
export const R=8.31446261815324, T0=298.15;
const exp=Math.exp,log=Math.log,sqrt=Math.sqrt;
export function nrtlPair(T,fit='joint'){
  const [a,b,e,c,d,f]=fit==='joint'?
    [-70.6905069827078,4120.536877110584,10.148990080521644,81.46224930561944,-4758.873113565173,-11.276536115386948]:
    [-3.0768,1203.7292,0,7.9385,-2099.6736,0];
  const aw=a+b/T+e*log(T), wa=c+d/T+f*log(T);
  return {aw,wa,gaw:exp(-.30*aw),gwa:exp(-.30*wa),haw:R*(b-e*T),hwa:R*(d-f*T)};
}
export function binary(T,x,fit='joint'){
  const {aw,wa,gaw,gwa,haw,hwa}=nrtlPair(T,fit), w=1-x;
  const dw=w+x*gaw,da=x+w*gwa, tw=x*gaw*aw/dw, ta=w*gwa*wa/da;
  const lnA=ta+w*gaw*(aw-tw)/dw-x*ta/da,lnW=tw+x*gwa*(wa-ta)/da-w*tw/dw;
  const excess=x*w*(haw*gaw/dw*(1-.3*(aw-tw))+hwa*gwa/da*(1-.3*(wa-ta)));
  return {lnA,lnW,aA:x*exp(lnA),aW:w*exp(lnW),excess};
}
export function acetonePs(T){
  return exp(73.239148-5626.8388/T+.0062588787*T-8.0570521*log(T)+1.2744038e-17*T**6)*1e-5;
}
export function waterPs(T){
  const u=Math.max(T,319.26658);
  const a=65.154421-6842.9073/u+.0027835112*u-6.1363762*log(u)+3.3116799e-18*u**6;
  return exp(a+(1/u-1/T)*(6842.9073+.0027835112*u*u-6.1363762*u+6*3.3116799e-18*u**7))*1e-5;
}
export const acVol=T=>R*10*508.1/47.0148*.2454841**(1+(1-T/508.1)**(2/7)); // cm³/mol
export function waterVol(T){
  return MW.WATER*1000/waterIf97(T,waterSaturationPressure(T),'liquid').densityKgPerM3;
}
const acA=sqrt(.42748*508.1**2.5/47.0148),wA=sqrt(.42748*647.3**2.5/220.4832);
const acB=.08664*508.1/47.0148,wB=.08664*647.3/220.4832;
// Redlich–Kwong, classical mixing. Select gas root by iteration from Z=1.
export function rk(T,P,y){
  const a=y*acA+(1-y)*wA, b=y*acB+(1-y)*wB, A=a*a*P/T**2.5, B=b*P/T;
  let Z=1;
  for(let i=0;i<8;i++){
    const dz=((Z-1)*Z*Z+(A-B-B*B)*Z-A*B)/(Z*(3*Z-2)+A-B-B*B);
    Z-=dz; if(Math.abs(dz)<1e-14) break;
  }
  requireState(Z>B && Z>.55,'Vapor root outside the low-pressure domain.');
  const L=Math.log1p(B/Z), ab=A/B*L, l=log(Z-B), t=Z-1;
  const phi=(ai,bi)=>exp(bi/b*t-l-ab*(2*ai/a-bi/b));
  return {Z,phiA:phi(acA,acB),phiW:phi(wA,wB),dep:R*T*(t-1.5*ab),sDep:R*(l-.5*ab)};
}
const cpA=[6.301134,.26058643,-.00012526906,2.0377156e-8],cpW=[33.738112,-.0070175634,2.7296105e-5,-1.6646536e-8,4.2976136e-12,-4.169608e-16];
function cpInt(T,c,entropy=false){
  let s=entropy?c[0]*log(T/T0):0;
  for(let i=entropy?1:0;i<c.length;i++){
    const n=i+(entropy?0:1);
    s+=c[i]*(T**n-T0**n)/n;
  }
  return s;
}
export function vaporH(T,P,y){return y*cpInt(T,cpA)+(1-y)*cpInt(T,cpW)+rk(T,P,y).dep;}
export function vaporS(T,P,y){return y*cpInt(T,cpA,true)+(1-y)*cpInt(T,cpW,true)-R*log(P)+rk(T,P,y).sDep;}
export function compress(T,P,to,y,n,p){
  requireState(to>P && to/P<=4,'Compressor pressure ratio must be above 1 and at most 4.');
  const hin=vaporH(T,P,y), sin=vaporS(T,P,y);
  const tsi=root(t=>vaporS(t,to,y)-sin,T,T+400);
  const hout=hin+(vaporH(tsi,to,y)-hin)/p.isoEff;
  const tout=root(t=>vaporH(t,to,y)-hout,tsi-1e-7,T+650);
  const gasKW=n*(hout-hin)/3600,shaftKW=gasKW/p.mechEff;
  return {T:tout,P:to,inletK:T,suctionBar:P,isentropicK:tsi,gasKW,shaftKW,electricKW:shaftKW/p.motor,volume:n*rk(T,P,y).Z*R*T/(100*P),residualKW:n*(vaporH(tout,to,y)-hout)/3600};
}
export function pureAcH(T){
  const ps=acetonePs(T);
  return vaporH(T,ps,1)-6960*4.1868*((508.1-T)/(508.1-329.40))**.36374;
}
const liquidReference=waterIf97(T0,waterSaturationPressure(T0),'liquid').enthalpyJPerKg;
export function pureWaterH(T){
  return -44010.375+(waterIf97(T,waterSaturationPressure(T),'liquid').enthalpyJPerKg-liquidReference)*MW.WATER/1000;
}
export function inventory(stream) {
  let m=0,q=0,z2=0,cp=0;
  for(const e of metals){
    const c=salts[e], k=(stream[c]??0)/MW[c]*formula[c][e], z=charge[e];
    m+=k; q+=z*k; z2+=z*z*k;
    cp+=k*({Ni:6.1,Co:38,Mg:40,Na:46.4,Fe:26,Al:45,Mn:50,Zn:46}[e]);
  }
  const acid=(stream.H2SO4??0)/MW.H2SO4;
  return {m,q,z2,acid,cp,sulfate:q*.5+acid};
}
export function dilute(sol,n) {
  return sol?{m:sol.m/n,q:sol.q/n,z2:sol.z2/n,acid:sol.acid/n,sulfate:sol.sulfate/n,cp:sol.cp/n}:null;
}
// Helgeson and Kirkham, Am. J. Sci. 274 (1974), Eq. 47, Table 14.
// Temperature in kelvin and density in g/cm³. Table 15 is a separate check.
export function waterPermittivity(T,d=MW.WATER/waterVol(T)){
  const c0=439.109592+T*(-2.33277456+T*(4.61662109e-3+T*(-4.03643333e-6+T*1.31604037e-9)));
  const c1=-218.995148+T*(1.00498361+T*(-1.35650709e-3+T*5.94046919e-7));
  const c2=18.2898246+T*(-.208896146+T*.000160491325);
  return c0+d*(c1+d*(c2+d*(154.8868-T*.0613941874-d*61.3542375)));
}
function dielectric(T,x) {
  const d=1/T-1/T0, w=1-x;
  const vw=waterVol(T),ew=waterPermittivity(T,MW.WATER/vw), ea=20.82882+7831.274*d;
  const eps=(x*MW.ACETONE*ea+w*MW.WATER*ew)/(x*MW.ACETONE+w*MW.WATER);
  const vol=acVol(T)*x+vw*w;
  const bjerrum=1.67100947e-5/(eps*T);
  const ap=sqrt(2*Math.PI*6.02214076e29/vol)*bjerrum**1.5/3;
  const born=1.67100947e-5/(6e-10*T)*(1/eps-1/ew);
  return {ap,born};
}
// Equivalent-fraction mixing. All non-H metal pairs have zero short-range
// parameters here. Powers of z and concentrations are still counted separately.
const ghb=exp(.2*5.366),gbh=exp(-.2*11.011),rho=14.9;
function acidState(T,x,inv,fit){
  const w=1-x, {m,q,z2,acid,sulfate}=inv,{ap,born}=dielectric(T,x);
  const {aw,wa,gaw,gwa,haw,hwa}=nrtlPair(T,fit);
  // HSO4− ⇌ H+ + SO4²−. Standard free energies on the molal scale,
  // then converted to mole-fraction basis for the activity calculation.
  const dg=11380, dh=-21930, dc=-209;
  const lnK=(dh/T0-dg/T0-dh/T+dc*(log(T/T0)-1+T0/T))/R-log(1000/MW.WATER);
  function at(b){
    const h=2*acid-b, s=sulfate-b, Q=h+q;
    const N=1+m+h+b+s, I=.5*(z2+h+4*s+b)/N, sq=sqrt(I);
    const pdh0=2*ap*I*sq/(1+rho*sq);
    const pdhZ=born-ap*(2/rho*Math.log1p(rho*sq)+sq/(1+rho*sq));
    const ghw=1+b/Q*(ghb-1),gbw=1+h/Q*(ghb-1);
    const gwh=1+b/Q*(gbh-1),gwb=1+h/Q*(gbh-1);
    const thw=-5*log(ghw),tbw=-5*log(gbw),twh=-5*log(gwh),twb=-5*log(gwb);
    const Dw=w+x*gaw+h*ghw+b*gbw+q+2*s, Da=x+w*gwa+2*Q;
    const Dh=w*gwh+x+Q,Db=w*gwb+x+Q;
    const tw=(x*gaw*aw+h*ghw*thw+b*gbw*tbw)/Dw,ta=w*gwa*wa/Da;
    const th=w*gwh*twh/Dh,tb=w*gwb*twb/Db;
    const hTerm=h*th/Dh,bTerm=b*tb/Db,wTerm=w*tw/Dw,aTerm=x*ta/Da;
    const lnH=th+w*ghw*(thw-tw)/Dw-aTerm-bTerm-ghw*thw-twh+pdh0+pdhZ;
    const lnB=tb+w*gbw*(tbw-tw)/Dw-aTerm-hTerm-gbw*tbw-twb+pdh0+pdhZ;
    const lnS=-2*(wTerm+aTerm+hTerm)+pdh0+4*pdhZ;
    const lnA=ta+w*gaw*(aw-tw)/Dw-aTerm-hTerm-bTerm+pdh0;
    const lnW=tw-wTerm+x*gwa*(wa-ta)/Da+h*gwh*(twh-th)/Dh+b*gwb*(twb-tb)/Db+pdh0;
    const excess=x*w*(haw*gaw/Dw*(1-.3*(aw-tw))+hwa*gwa/Da*(1-.3*(wa-ta)));
    return {h,b,s,N,I,lnH,lnB,lnS,lnA,lnW,excess,aA:x/N*exp(lnA),aW:w/N*exp(lnW)};
  }
  // Strong-acid limit: first proton released completely, negligible OH−.
  // Resolve bisulfate explicitly. Neutral acid vapor is excluded.
  let b=.9*Math.min(2*acid,sulfate),state,err=Infinity;
  for(let i=0;i<45;i++){
    state=at(b);
    const {lnH,lnB,lnS,N}=state;
    const k=exp(lnK-lnH-lnS+lnB)*N;
    // At fixed activities, take the stable smaller quadratic root.
    const z=2*acid+sulfate+k,bs=4*acid*sulfate/(z+sqrt(z*z-8*acid*sulfate));
    err=Math.abs(bs-b)/acid;
    if(err<2e-11) break;
    const mix=i<5?.92:.65;
    b+=mix*(bs-b);
  }
  requireState(err<1e-8,'Electrolyte speciation did not converge.');
  const {N,I}=state;
  const electro=t=>{
    const f=dielectric(t,x);
    return 2*I*N*(f.born-2*f.ap/rho*Math.log1p(rho*sqrt(I)));
  };
  const longHeat=-R*T*T*(electro(T+.005)-electro(T-.005))/.01;
  // Reference salt inventory is fully dissociated in water at 25 °C.
  const ionHeat=21930*b+(inv.cp-293*state.s-84*b)*(T-T0);
  state.excess+=longHeat+ionHeat;
  state.ionicHeat=ionHeat; state.longHeat=longHeat; state.error=err;
  return state;
}
export function liquid(T,P,x,inv,fit='joint'){
  requireState(T>270&&T<445&&x>=0&&x<=1,'Liquid state outside recovery model domain.');
  const a=inv?.acid>1e-16?acidState(T,x,inv,fit):binary(T,x,fit);
  a.hL=x*pureAcH(T)+(1-x)*pureWaterH(T,P)+a.excess;
  return a;
}
export function vle(T,P,x,inv,fit='joint'){
  const l=liquid(T,P,x,inv,fit), pa=acetonePs(T),pw=waterPs(T);
  const a=l.aA*pa*rk(T,pa,1).phiA*exp(acVol(T)*(P-pa)*.1/(R*T));
  const w=l.aW*pw*rk(T,pw,0).phiW*exp(waterVol(T)*(P-pw)*.1/(R*T));
  let y=a/(a+w),total;
  for(let i=0;i<6;i++){
    const v=rk(T,P,y),ay=a/v.phiA,wy=w/v.phiW;
    total=ay+wy;
    const ynew=ay/total;
    if(Math.abs(ynew-y)<1e-12) break;
    y=ynew;
  }
  return {...l,T,P,x,y,hV:vaporH(T,P,y),residual:log(total/P)};
}
export function bubble(P,x,inv,fit='joint',guess){
  let T=guess??clip(373.15-45*(1-exp(-11*x))+27*log(P),285,397),s;
  for(let i=0;i<12;i++){
    const st=vle(T,P,x,inv,fit);
    if(Math.abs(st.residual)<2e-11) return st;
    const slope=s?(st.residual-s.residual)/(st.T-s.T):(.036-.006*x)*((360/T)**2);
    T=clip(T-clip(st.residual/slope,-25,25),273,430);s=st;
  }
  throw new Error('Bubble point did not converge at '+P+' bar.');
}
export function aqueousPressure(T,inv,fit='joint'){
  let P=waterPs(T);
  for(let j=0;j<9;j++){
    const r=vle(T,P,0,inv,fit).residual;
    if(Math.abs(r)<1e-11) return P;
    P*=exp(r);
  }
  throw new Error('Water bubble pressure did not converge.');
}
