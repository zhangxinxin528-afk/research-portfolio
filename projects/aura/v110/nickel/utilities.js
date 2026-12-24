// Pinch targets at fixed process states. Signed duty q>0 means heat is needed.
// Heat already exchanged in a HeatX is excluded from the cascade.
import {sum,requireState,root,clip} from './math.js';
import {mol,MW,total} from './chemistry.js';
import {waterPs,aqueousPressure,dilute,inventory} from './fluid.js';
import {atVapor,hLiquid,hVapor,volatileMoles} from './enthalpy.js';
import {waterIf97,waterSaturationPressure} from '../shared/aqueous/water-if97.js';
function segments(route,p,m,e){
  const seg=[],done=new Set(),{s,graph}=m,{states:t,duties:q}=e;
  function range(id,u,v,heat){
    if(Math.abs(heat)<1e-8) return;
    seg.push({id,lo:Math.min(u,v),hi:Math.max(u,v),q:heat});
  }
  const point=(id,T,heat)=>range(id,T,T,heat);
  if(route==='MVR'){
    function condenser(id){
      const [a,b]=[t[graph[id].inputs[0]],t[graph[id].outputs[0]]];
      const Tc=b.T+273.15,ps=waterSaturationPressure(Tc);
      const hi=waterIf97(a.T+273.15,ps,'vapor').enthalpyJPerKg,hv=waterIf97(Tc,ps,'vapor').enthalpyJPerKg,hl=waterIf97(Tc,ps,'liquid').enthalpyJPerKg;
      const sensible=q[id]*(hi-hv)/(hi-hl);
      range(id,a.T,b.T,sensible);point(id,b.T,q[id]-sensible);
      done.add(id);
    }
    condenser('B-HX');
    if(p.layout==='dual')condenser('F-HX');
    point('ASC + E-FIN',25,q.ASC+q['E-FIN']);
    done.add('ASC');done.add('E-FIN');
    // Reconstruct the sensible and boiling segments at the discharge pressure.
    const feed=s.FEED,bulk=t.BULKLIQ,evaporated=mol(s.BULKVAP);
    const start=atVapor(feed,bulk.P,0,p);
    requireState(start.T>65,'The warm evaporator feed would already be boiling.');
    range('E-BULK',65,start.T,start.H-t['E-PRE'].H);
    let last=start;
    // Pinch temperatures must be explicit enthalpy breakpoints. A uniform
    // vapor-fraction grid alone shifts a large latent interval across the pinch.
    const knots=Array.from({length:36},(_,i)=>({V:evaporated*(i+1)/36}));
    const pinch=t['B-HOT'].T-p.approach;
    if(pinch>start.T+1e-8 && pinch<bulk.T-1e-8){
      const V=root(v=>atVapor(feed,bulk.P,v,p,pinch+273.15).T-pinch,0,evaporated,evaporated*1e-11);
      knots.push({V,temperature:pinch}); knots.sort((a,b)=>a.V-b.V);
    }
    for(const {V,temperature} of knots){
      const now=atVapor(feed,bulk.P,V,p,last.T+273.15);
      point('E-BULK',temperature??(V===evaporated?bulk.T:now.T),now.H-last.H);last=now;
    }
    done.add('E-BULK');
    if(p.layout==='dual'){
      const v=s.BULKLIQ, P=t.BCOOL.P;
      // Let down the hot concentrate before following its cooling curve.
      const onset=atVapor(v,P,0,p);
      const initial=Math.min(t.BULKLIQ.H,onset.H);
      const tb=Math.min(onset.T,bulk.T);
      if(t.BULKLIQ.H>initial)point('E-COOL',tb,initial-t.BULKLIQ.H);
      let h=initial,u=tb;
      while(u>25+1e-9){
        const low=Math.max(25,Math.ceil(u/2.5-1)*2.5);
        const h2=hLiquid(v,low,P,p);
        range('E-COOL',low,u,h2-h);u=low;h=h2;
      }
      done.add('E-COOL');
    }
    for(const id of ['D-COND','D-EVAP',...(p.layout==='warm'?['F-COND']:[])]){
      const a=graph[id].inputs[0], b=graph[id].outputs[0], from=t[a],to=t[b], st=s[b];
      const boil=root(x=>waterPs(x+273.15)-to.P,.1,80);
      const hv=hVapor(st,boil,to.P), hl=hLiquid(st,boil,to.P,p);
      if(q[id]>0){
        range(id,from.T,boil,hl-from.H);point(id,boil,hv-hl);range(id,boil,to.T,to.H-hv);
      }else{
        range(id,from.T,boil,hv-from.H);point(id,boil,hl-hv);range(id,boil,to.T,to.H-hl);
      }
      done.add(id);
    }
  }
  for(const [key,duty] of Object.entries(q)){
    if(done.has(key)||Math.abs(duty)<1e-8)continue;
    const [id,part]=key.split('/'),block=graph[id];
    const states=[...block.inputs,...block.outputs].map(k=>t[k]),temps=states.map(a=>a.T);
    if(part)point(key,part==='reboiler'?m.columns[id].bottom:m.columns[id].top,duty);
    else if(block.type==='RStoic')point(id,t[block.outputs[0]].T,duty);
    else if(block.type==='Heater'&&Math.abs(states[0].vf-states[1].vf)<1e-6)range(id,...temps,duty);
    else point(id,duty>0?Math.max(...temps):Math.min(...temps),duty);
  }
  const err=sum(seg.map(a=>a.q))-e.closure.external;
  requireState(Math.abs(err)<1e-5*Math.max(1,p.rate/1000),'Heat-curve residual '+err+' kW.');
  return seg;
}
// For the specified 5–15 K approach the water cooling curve is always above
// all three refrigeration levels. These ordered sinks permit a direct
// lexicographic solution of the cascade LP: minimize steam, then take as much
// cooling as feasible at each successively colder level. Check both sides
// of every latent step and enforce zero residual at the final level.
export function cascade(seg,p) {
  const dt=p.approach, rT=[25-dt,15-dt,5-dt],cop=rT.map(T=>p.carnot*(T+273.15)/(40-T));
  const shifted=seg.map(({id,lo,hi,q})=>{
    const d=Math.sign(q)*dt/2;
    return {id,a:lo+d,b:hi+d,q};
  });
  const utility=[[120-dt/2,120-dt/2],[20+dt/2,30+dt/2],...rT.map(t=>[t+dt/2,t+dt/2])];
  const knots=[...new Set([...shifted.flatMap(k=>[k.a,k.b]),...utility.flat()].map(x=>+x.toFixed(7)))].sort((a,b)=>b-a);
  function portion(a,b,T,above) {
    if(b-a<1e-6)return (above?T<a-1e-7:T<=a+1e-7)?1:0;
    return clip((b-T)/(b-a),0,1);
  }
  const events=knots.flatMap(T=>[true,false].map(above=>{
    const base=-sum(shifted.map(({a,b,q})=>portion(a,b,T,above)*q));
    return {T,above,base,u:utility.map(([a,b])=>portion(a,b,T,above))};
  }));
  const heat=Math.max(0,...events.filter(k=>k.u[0]).map(k=>-k.base));
  for(const r of events)r.available=r.base+heat*r.u[0];
  const sinks=[];
  for(let i=1;i<=4;i++){
    const qty=Math.max(0,Math.min(...events.filter(k=>k.u[i]>1e-10).map(k=>k.available/k.u[i])));
    sinks.push(qty);
    for(const r of events)r.available-=r.u[i]*qty;
  }
  const min=Math.min(...events.map(r=>r.available)),last=events.at(-1).available;
  requireState(min> -1e-5 && Math.abs(last)<1e-5,'Insufficient utility temperature range for this heat cascade.');
  const refrigeration=sum(cop.map((c,i)=>sinks[i+1]/c));
  return {heat,cooling:sinks[0],refrigeration,cop,levels:rT,loads:sinks.slice(1),min,last,
    recovered:sum(seg.map(s=>Math.max(0,s.q)))-heat,
    events:events.map(({T,above,available})=>({T,above,available}))};
}
export function utilities(route,p,m,e){
  const intervals=segments(route,p,m,e), h=cascade(intervals,p);
  const machines=sum(Object.values(e.rotating).map(k=>k.electricKW));
  const base=p.rate/1000,elec=machines+h.refrigeration;
  return {...h,intervals,machines,values:{externalHeat:h.heat*.0036/base,cooling:h.cooling*.0036/base,
    electricity:elec/base,refrigeration:h.refrigeration/base,machines:machines/base,recovered:h.recovered*.0036/base}};
}
export function economy(p,v) {
  const costs={
    nickel:v.freshNi*p.nickelPrice,solvent:v.makeup*p.solventPrice,heat:v.externalHeat*p.heatPrice,
    power:v.electricity*p.electricPrice,cooling:v.cooling*p.coolingPrice,
    treatment:v.purge*p.purgeFee,credit:-v.purgeNi*p.credit
  };
  const conversion=costs.heat+costs.solvent+costs.power+costs.cooling;
  const resource=costs.nickel+conversion;
  const net=resource+costs.treatment+costs.credit;
  return {costs,values:{conversion,resource,net,annual:net*p.hours*p.rate/1000}};
}
