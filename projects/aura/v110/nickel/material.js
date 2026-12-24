// Independent steady-state material solves. Normalize on solid product only.
// Neither the apparatus nor any of its reference results is needed at runtime.
import {AW,MW,fn,fw,niHex,comps,metals,salts,vec,add,sub,mul,total,mol,metal,asLiquid,recipe,ppm,acidMolal,niMolal} from './chemistry.js';
import {maxAbs,requireState,linear,root} from './math.js';
import {brine,saturatedNi} from './pitzer.js';
import {bubble,dilute,inventory} from './fluid.js';
import {column} from './columns.js';
import {recoveryFeed} from './enthalpy.js';
import {auditNetwork} from './network.js';
const delta=(x,y)=>maxAbs(comps.map(c=>x[c]-y[c]));
function contact(cake,rinse,loss,displace,hold) {
  const sold=cake.HEX, dissolved=sold*loss, solid=sold-dissolved;
  const old=mul({...cake,HEX:0},1-displace), pool=add(rinse,asLiquid(dissolved));
  const split=(hold*solid-total(old))/total(pool);
  requireState(split>=0&&split<=1,'Insufficient rinse for the cake liquid hold-up.');
  const wet=add(old,mul(pool,split),{HEX:solid});
  const slurry=add(cake,pool,{HEX:-dissolved}),effluent=sub(slurry,wet);
  return {wet,slurry,effluent,dissolved,split};
}
function wash(p,ac,mother,gross) {
  const captured=gross*p.capture,hold=p.hold*captured;
  const wet=add(mul(mother,hold/total(mother)),{HEX:captured});
  const stages=ac?p.acContacts:p.waterContacts, loss=ac?1-(1-p.acLoss)**(1/stages):p.waterLoss;
  const displace=ac?p.acDisplace:p.waterDisplace;
  const s={WETCAKE:wet};
  const calls=[];
  if(ac){
    const frac=blendFraction(p.blend);
    s.WASHIN=mul(vec({WATER:1-frac,ACETONE:frac}),p.acWash*captured);
    if(stages===1) {
      const t=contact(wet,s.WASHIN,loss,displace,p.hold);
      calls.push(t); s['W-SLURRY']=t.slurry; s.WASHED=t.wet; s.WASHLIQ=t.effluent;
    }else{
      let recycle=s.WASHIN, a,b;
      for(let i=0;i<100;i++){
        a=contact(wet,recycle,loss,displace,p.hold);
        b=contact(a.wet,s.WASHIN,loss,displace,p.hold);
        if(delta(b.effluent,recycle)<1e-10) break;
        requireState(i<99,'Countercurrent wash failed to converge.');
        recycle=b.effluent;
      }
      calls.push(a,b);
      Object.assign(s,{'W-SLURRY':a.slurry,'W-CAKE1':a.wet,'W-SL2':b.slurry,WRTN:b.effluent,WASHED:b.wet,WASHLIQ:a.effluent});
    }
  } else {
    let current=wet;
    s.WASHIN=vec(); s.WASHLIQ=vec();
    for(let i=0;i<stages;i++){
      const rinse=vec({WATER:p.waterWash*current.HEX});
      const t=contact(current,rinse,loss,displace,p.hold);
      current=t.wet; calls.push(t);
      s.WASHIN=add(s.WASHIN,rinse);s.WASHLIQ=add(s.WASHLIQ,t.effluent);
    }
    s.WASHED=current; s['W-SLURRY']=add(current,s.WASHLIQ);
  }
  const prod={...s.WASHED,ACETONE:0,WATER:0}, residual=ac?p.solventResidue:0;
  const kg=total(prod)/(1-residual-p.moisture);
  prod.WATER=p.moisture*kg; prod.ACETONE=residual*kg;
  s.PRODUCT=prod; s.OFFLIQ=sub(s.WASHED,prod);
  requireState(s.OFFLIQ.WATER>=0&&s.OFFLIQ.ACETONE>=0,'Drying targets exceed entrained solvent or water.');
  return {s,calls};
}
const blendFraction=vol=>.784*vol/(.784*vol+.997*(1-vol));
function aliases(s,groups){
  for(const g of groups){
    const [src,...targets]=g.split(' ');
    for(const k of targets) s[k]=s[src];
  }
}
function waterMaterial(p){
  const n=p.waterSLE==='specified'?p.waterNi:saturatedNi(p.waterAcid,p.waterSLE==='T1'?1:5);
  const gross=p.rate/(p.capture*(1-p.waterLoss)**p.waterContacts),fresh=recipe(p);
  const unit=vec({WATER:1,NiSO4:n*MW.NiSO4/1000,H2SO4:p.waterAcid*MW.H2SO4/1000});
  // Inert sulfate salts follow acid through the splitter and both contacts.
  for(const e of metals.slice(1)) unit[salts[e]]=unit.H2SO4*fresh[salts[e]]/fresh.H2SO4;
  function train(water) {
    const mother=mul(unit,water),{s,calls}=wash(p,false,mother,gross);
    const fines=vec({HEX:gross*(1-p.capture)});
    const filtrate=sub(mother,{...s.WETCAKE,HEX:0});
    const low=mul(filtrate,1-p.waterPurge), back=add(low,s.WASHLIQ);
    return {s,calls,mother,fines,low,filtrate,back};
  }
  // Affine balances for NiSO4 and H2SO4. Use well-scaled differences so
  // the solution remains accurate at small and large production rates.
  const a=train(p.rate), b=train(2*p.rate);
  const balance=(obj,key)=>obj.mother[key]+(key==='NiSO4'?gross*fn:0)-obj.back[key];
  const keys=['NiSO4','H2SO4'];
  const [F,dW]=linear(keys.map(k=>[fresh[k],(balance(a,k)-balance(b,k))/p.rate]),keys.map(k=>balance(a,k)));
  const W=p.rate+dW;
  requireState(F>0&&W>0,'Impossible nickel/acid balance. Check feed and mother liquor composition.');
  const {s,calls,mother,fines,low,filtrate,back}=train(W);
  requireState(filtrate.WATER>0,'No free filtrate at this cake hold-up.');
  s.FEED=mul(fresh,F);
  const bulk=p.bulkSpec==='vapor'?p.bulkVF*mol(s.FEED)*MW.WATER:s.FEED.WATER-s.FEED.NiSO4/MW.NiSO4*1000/p.bulkNi;
  s.BULKVAP=vec({WATER:bulk});s.BULKLIQ=sub(s.FEED,s.BULKVAP);
  s.RETURN=back; s.CRYFEED=add(s.BULKLIQ,s.RETURN);
  s.CRYRAW=add(sub(s.CRYFEED,asLiquid(gross)),{HEX:gross});
  s.FINVAP=vec({WATER:s.CRYRAW.WATER-W});
  requireState(bulk>0&&s.FINVAP.WATER>0,'Evaporation split leaves a negative vapor load.');
  s.SLOW=add(mother,{HEX:gross}); s.FINES=fines;
  s.FILTRATE=filtrate; s.RAWFILT=add(filtrate,fines);s.PURGE=mul(filtrate,p.waterPurge);
  s['R-LOW']=low; s['L-COND']=add(s.FINVAP,s.OFFLIQ);
  s.WCLEAN=add(s['L-COND'],s.BULKVAP); s.WATOUT=sub(s.WCLEAN,s.WASHIN);
  aliases(s,['FEED E-PRE','BULKVAP B-SUP B-HOT B-COOL BCOND','BULKLIQ BFLOW','SLOW SLURRY','RETURN RECFEED','WASHIN W-LOW',
    'OFFLIQ DRYVAP DCOND D-LIFTED','L-COND L-RET','FINVAP FCOND']);
  if(p.layout==='dual')aliases(s,['BULKLIQ BCOOL','FINVAP F-MID F-SUP F-HOT']);
  return {s,mother,calls,iterations:1,method:'linear',residual:delta(s.CRYRAW,add(s.SLOW,s.FINVAP))};
}
// Apparent vapor fraction fixes total vapor. Solve liquid acetone by
// equating A in the two products to A in the inlet at its bubble point.
export function recycleFlash(feed,p) {
  const n=mol(feed)*p.evapVF, a=feed.ACETONE/MW.ACETONE, w=feed.WATER/MW.WATER, L=a+w-n;
  requireState(L>a && n>a,'Infeasible recycle evaporation fraction.');
  const inv=dilute(inventory(feed),L);
  let t,eq;
  const residual=x=>{
    eq=bubble(p.evapP,x,inv,p.solventFit,t);t=eq.T;
    return L*x+n*eq.y-a;
  };
  let x=0,lo=0,hi=a/L;
  // Secant with a physical bracket. x is on a solvent-only basis.
  let f=-a,g=residual(hi);
  for(let i=0;i<35;i++){
    x=(lo*g-hi*f)/(g-f);
    const v=residual(x);
    if(Math.abs(v)<1e-12*Math.max(1,a))break;
    if(v>0){hi=x;g=v;}else{lo=x;f=v;}
  }
  const defect=L*x+n*eq.y-a;
  requireState(Math.abs(defect)<1e-9*Math.max(1,a),'Recycle flash did not converge.');
  const vap=vec({ACETONE:(a-L*x)*MW.ACETONE,WATER:(n-a+L*x)*MW.WATER});
  return {vap,liq:sub(feed,vap),T:eq.T,y:eq.y,x,defect};
}
function acetoneMaterial(p){
  const fresh=mul(recipe(p),50000),cut=vec({WATER:p.pre*fresh.WATER});
  const pre=sub(fresh,cut),purity=blendFraction(p.blend),c=p.endpoint/1e6;
  let aq=vec(),topPurity=purity+.005,seed,s,calls,ml,flash,passes=0,trips=0,residual=Infinity;
  // Outer design loop solves the actual top composition, not a stored split.
  for(let round=0;round<45;round++){
    for(let j=0;j<230;j++){
      trips++;
      const cry=add(aq,pre),acetone=p.ratio*cry.WATER;
      const solvent=vec({ACETONE:acetone,WATER:acetone*(1/purity-1)});
      const feed=add(cry,solvent);
      const gross=(metal(feed)-c*total(feed))/(niHex-c);
      requireState(gross>0 && gross*fn<feed.NiSO4 && gross*fw<feed.WATER,'No feasible hydrate formation at this specified endpoint.');
      ml=sub(feed,asLiquid(gross));
      const washOut=wash(p,true,ml,gross); s=washOut.s;calls=washOut.calls;
      s.FEED=fresh;s.PVAP=cut;s.PCON=pre;s.CRYFEED=cry;s.SOLVENT=solvent;
      s.SLURRY=add(ml,{HEX:gross});s.FILTRATE=sub(s.SLURRY,s.WETCAKE);
      s.RECFEED=add(s.FILTRATE,s.WASHLIQ,s.OFFLIQ);
      s.COLFEED=mul({...s.RECFEED,HEX:0},1-p.guard);s.FINES=sub(s.RECFEED,s.COLFEED);
      const a=s.COLFEED.ACETONE*p.primary;
      s.ACDIST=vec({ACETONE:a,WATER:a*(1/topPurity-1)});
      s.BOTTOMS=sub(s.COLFEED,s.ACDIST);
      requireState(s.BOTTOMS.WATER>0,'Recovery column needs more feed water.');
      s.PURGE=mul(s.BOTTOMS,p.acPurge);s.AQREC=mul(s.BOTTOMS,1-p.acPurge);
      flash=recycleFlash(s.AQREC,p);
      s.AQCON=flash.liq; s.EVVAP=flash.vap;
      residual=delta(aq,s.AQCON);
      aq=s.AQCON;
      if(residual<2e-9)break;
      requireState(j<229,'Aqueous recycle did not converge.');
    }
    const col=column(s.COLFEED,p,true,recoveryFeed(s,p),seed);
    passes+=col.iteration;seed=col.seed;
    if(Math.abs(col.purity-topPurity)<2e-12)break;
    topPurity=col.purity;
    requireState(round<44,'Solvent column / recycle did not converge.');
  }
  s.BLEND=add(s.SOLVENT,s.WASHIN);
  let sec=vec();
  if(p.columns===2){
    const a=s.EVVAP.ACETONE*p.secondary;
    sec=vec({ACETONE:a,WATER:a*(1/p.secondaryPurity-1)});
    s.SACD=sec;s['W-BOT']=sub(s.EVVAP,sec);
    aliases(s,['SACD SACRET','W-BOT W-COOL WWCOLD','EVVAP W-PRE']);
  }else s.WWCOLD=s.EVVAP;
  s.MAKEUP=sub(s.BLEND,add(s.ACDIST,sec));
  requireState(s.MAKEUP.WATER>=-1e-9 && s.MAKEUP.ACETONE>=-1e-9,'Recovered solvent is wetter than the blend specification. Increase primary reflux or lower blend strength.');
  aliases(s,['PCON P-CHOT PCW PCH PFEED','PVAP P-SUP P-HOT PCOND PWOUT','FEED P-FEED P-2PH','AQREC A-LOW A-2PH',
    'EVVAP A-SUP A-HOT CONDENS WATOUT','AQCON AQWARM AQCHILL AQCOLD','COLFEED PUMPED','ACDIST REC-P',
    'BLEND WARMAC COOLAC','OFFLIQ D-VAP D-LIQ D-RET','WWCOLD WWOUT']);
  const scale=p.rate/s.PRODUCT.HEX;
  for(const k of Object.keys(s))s[k]=mul(s[k],scale);
  calls=calls.map(t=>({...t,wet:mul(t.wet,scale),slurry:mul(t.slurry,scale),effluent:mul(t.effluent,scale),dissolved:t.dissolved*scale}));
  const main=column(s.PUMPED,p,true,recoveryFeed(s,p),seed);
  const columns={RECOV:main};
  if(p.columns===2) columns.WREC=column(s['W-PRE'],p,false,348.15);
  return {s,mother:mul(ml,scale),calls,iterations:trips,columnSteps:passes,method:'recycle',residual:residual*scale,columns,
    flash:{T:flash.T,y:flash.y,x:flash.x,defect:flash.defect*scale}};
}
export function material(route,p){
  requireState(['ASC','MVR'].includes(route),'Unknown route.');
  const ac=route==='ASC', m=ac?acetoneMaterial(p):waterMaterial(p);
  const {s,mother}=m,product=s.PRODUCT,base=p.rate/1000;
  const qc=auditNetwork(route,p,s);
  const trace=Object.fromEntries(metals.slice(1).map(e=>[e,ppm(metal(product,e),product)]));
  const values={crystals:product.HEX,product:total(product),feed:total(s.FEED),freshNi:metal(s.FEED)/base,
    crystalRecovery:p.rate*niHex/metal(s.FEED),productNi:metal(product)/base,
    purge:total(s.PURGE)/base/1000,purgeNi:metal(s.PURGE)/base,finesNi:metal(s.FINES)/base,
    losses:(metal(s.PURGE)+metal(s.FINES))/base,makeup:ac?s.MAKEUP.ACETONE/base:0,
    productAcid:ppm(product.H2SO4,product),productWater:ppm(product.WATER,product),productAcetone:ppm(product.ACETONE,product),
    traceTotal:Object.values(trace).reduce((a,b)=>a+b),wastewater:ac?ppm(s.WWOUT.ACETONE,s.WWOUT):0,
    endpoint:ppm(metal(mother),mother),motherNi:niMolal(mother),motherAcid:acidMolal(mother),
    waterRemoved:ac?s.PVAP.WATER/s.FEED.WATER:s.BULKVAP.WATER/s.FEED.WATER,
    wash:total(s.WASHIN)/base,evaporation:ac?s.PVAP.WATER+s.EVVAP.WATER:s.BULKVAP.WATER+s.FINVAP.WATER};
  requireState(Math.abs(product.HEX-p.rate)<1e-6&&Math.abs(values.freshNi-values.losses-values.productNi)<1e-6,'Production rate or nickel balance failed.');
  const screens=[];
  function screen(key,st,T,fixed=false){
    screens.push({key,points:[1,5].map(model=>brine(niMolal(st),acidMolal(st),model,T,fixed))});
  }
  if(ac)screen('PFEED',s.PFEED,298.15);
  else{
    screen('BULKLIQ',s.BULKLIQ,273.15+p.bulkT);
    if(p.layout==='dual')screen('BCOOL',s.BCOOL,298.15);
    screen('MOTHER',mother,298.15,true);
  }
  return {...m,...qc,values,trace,screens};
}
