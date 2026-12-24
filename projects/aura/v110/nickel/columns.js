// Two-phase MESH with nonvolatile electrolytes and two volatile components.
// 20 stages including a total condenser and a kettle reboiler. Every internal
// link closes total, acetone and energy balances. Salt flux below the feed is
// the feed salt flux. Unknowns: x2..x19, V2..V20, plus optional xD.
import {MW,mol} from './chemistry.js';
import {columnFeedP} from './inputs.js';
import {clip,linear,maxAbs,requireState,sum} from './math.js';
import {bubble,liquid,dilute,inventory} from './fluid.js';

export function column(feed,p,primary,feedT,seed=null){
  const ac=feed.ACETONE/MW.ACETONE, w=feed.WATER/MW.WATER, F=ac+w, z=ac/F;
  const inv=primary?inventory(feed):null;
  const stop=primary?12:10,Ptop=primary?p.primaryP:p.secondaryP,dp=primary?.005:.02/19;
  const fit=p.solventFit,rec=primary?p.primary:p.secondary;
  const purity=p.secondaryPurity,xdFixed=purity/MW.ACETONE/(purity/MW.ACETONE+(1-purity)/MW.WATER);
  const hF=liquid(feedT,primary?columnFeedP(p):1.15,z,dilute(inv,F),fit).hL;
  const zD=rec*z;
  const size=primary?38:37;
  const cc=primary?1:Math.max(.00002, z);
  const initial=()=>{
    if(seed?.length===size) return seed.slice();
    const xd=primary?clip(.837+.7*(z-.282)+.35*(p.primaryRR-.02775),.74,.94):xdFixed;
    const d=zD/xd,b=1-d,xb=(z-zD)/b;
    const v2=d*(1+(primary?p.primaryRR:4.15));
    const a=Array(size).fill(0);
    if(primary)a[37]=xd;
    for(let i=2;i<=20;i++){
      a[i+16]=primary?(i===2?v2:i<=stop?d*1.021:i<18?d*1.38:i===18?1.21*d:d*1.16):
        i<=stop?(i===2?v2:v2*.92):.023+v2;
    }
    let below=xb;
    for(let i=19;i>=2;i--){
      if(i<stop){
        a[i-2]=primary?(i===2?.55:.49):(i===2?.078:i===3?.0075:z*1.54);
      }else{
        const v=a[i+17], l=b+v;
        const y=bubble(Ptop+dp*i,below,dilute(inv,F*(i===19?b:b+a[i+18])),fit).y;
        below=(b*xb+v*y)/l;
        a[i-2]=below;
      }
    }
    return a;
  };
  function evaluate(a,prev) {
    const xd=primary?a[37]:xdFixed,d=zD/xd,b=1-d,xb=(z-zD)/b;
    requireState(xd>z && xd<1 && xb>=0 && xb<1 && d>0 && b>0,'Infeasible distillate recovery specification.');
    const V=i=>i>20?0:a[i+16];
    const stages=[null];
    for(let i=1;i<=20;i++){
      const x=i===1?xd:i===20?xb:a[i-2], v=i===1?0:V(i), l=V(i+1)+(i<stop?-d:b);
      const old=prev?.stages[i],den=i<stop||!primary?1:l;
      requireState(x>0 && x<1 && l>0 && (i===1 || v>0),'Tray composition or flow is nonphysical.');
      const eq=old?.x===x && old.den===den?old.eq:
        bubble(Ptop+(i-1)*dp,x,i>=stop?dilute(inv,l*F):null,fit,old?.eq.T);
      stages.push({x,l,v,den,eq});
    }
    const top=stages[1],second=stages[2];
    const qc=V(2)*(top.eq.hL-second.eq.hV), hD=d*top.eq.hL;
    const residual=[second.eq.y-xd];
    for(let j=3;j<=20;j++){
      const up=stages[j-1],s=stages[j],hasFeed=j>stop;
      residual.push((s.v*s.eq.y-up.l*up.x-zD+(hasFeed?z:0))/cc);
      residual.push((s.v*s.eq.hV-up.l*up.eq.hL-hD+qc+(hasFeed?hF:0))/(40000*(primary?1:Math.max(.01,cc))));
    }
    if(primary) residual.push((V(2)-d*(1+p.primaryRR))/d);
    return {residual,stages,xd,xb,d,b,qc,qr:hD+b*stages[20].eq.hL-hF-qc};
  }
  let a=initial(),value=evaluate(a),iteration=0;
  const norm=r=>sum(r.map(v=>v*v));
  while (maxAbs(value.residual)>2e-9 && iteration<45){
    iteration++;
    const J=Array.from({length:size},()=>new Float64Array(size));
    for(let k=0;k<size;k++){
      const step=1e-6*Math.max(.0001,Math.abs(a[k]));
      const moved=a.slice(); moved[k]+=step;
      const test=evaluate(moved,value);
      for(let j=0;j<size;j++) J[j][k]=(test.residual[j]-value.residual[j])/step;
    }
    const delta=linear(J,value.residual.map(v=>-v)), sse=norm(value.residual);
    let step=1;
    for(;step>=1/65536;step*=.5){
      const other=a.map((v,i)=>v+step*delta[i]);
      try{
        const next=evaluate(other,value);
        if(norm(next.residual)<sse) {a=other;value=next;break;}
      }catch(err){ if(!(err instanceof RangeError))throw err; }
    }
    if(step<1/65536) break;
  }
  const {stages,xd,xb,d,b,qc,qr,residual}=value, rr=stages[1].l/d;
  requireState(maxAbs(residual)<=2e-9 && qr>0 && qc<0 && rr>0,
    (primary?'RECOV':'WREC')+' failed equilibrium or energy convergence. Residual '+maxAbs(residual).toExponential(3));
  const distA=ac*rec*MW.ACETONE, distW=F*d*(1-xd)*MW.WATER;
  const trays=stages.slice(1).map(({x,l,v,eq},i)=>{
    const salts=i+1>=stop?mol(feed)-F:0;
    return {stage:i+1,T:eq.T-273.15,P:eq.P,x:x*l*F/(l*F+salts),y:i===0?null:eq.y,
      vapor:v*F,liquid:l*F+salts,xSolvent:x,bubbleResidual:eq.residual};
  });
  return {seed:a,iteration,distA,distW,reflux:rr,purity:distA/(distA+distW),recovery:rec,
    boilup:stages[20].v*F,top:trays[0].T,bottom:trays[19].T,
    condenser:qc*F/3600,reboiler:qr*F/3600,stages:trays,residual:maxAbs(residual),
    heatBalance:(qc+qr+hF-d*stages[1].eq.hL-b*stages[20].eq.hL)*F/3600};
}
