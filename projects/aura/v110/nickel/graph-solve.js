import {solve} from './solve.js';
import {validate,address} from './flowsheet.js';
import {add,sub,mul,total,fn,asLiquid,metal,niHex,comps,closure,vec} from './chemistry.js';
import {hLiquid,hVapor,liquidTemperature,partial,pump,acMoleFraction,volatileMoles} from './enthalpy.js';
import {compress} from './fluid.js';
import {requireState,linear} from './math.js';

const sum=a=>a.reduce((x,y)=>x+y,0);
const ratio=(x,y)=>y>1e-14?x/y:0;
const componentKey={HEX:'solid',WATER:'water',ACETONE:'acetone'};
const frac=(b,c)=>ratio(b.out[0][c],b.feed[c]);
function settings(b,p){
 const {type,id,first,feed,out}=b;
 const v={P:first?.P,T:first?.T,factor:1,Q:0,duty:b.energy.internal,limit:0};
 for(const k of ['isoEff','mechEff','motor','pumpEff'])v[k]=p[k]*100;
 if(type==='FSplit')v.split=100*ratio(total(out[0]),total(feed));
 if(type==='RStoic')v.conversion=100*(id==='ASC'?ratio((out[0].HEX-feed.HEX)*fn,feed.NiSO4):ratio(feed.HEX-out[0].HEX,feed.HEX));
 if(out.length===2)for(const [k,key] of Object.entries(componentKey))v[key]=100*frac(b,k);
 return v;
}
// Design mode solves endpoint, wash, recycle and multistage columns together.
// Off-design mode fixes the design's component recoveries, not its stream flows.
// All incoming material and energy come from the user's current edges.
function massStep(b,ins,probe=false){
 const {type,id,spec:v}=b,feed=add(...ins);
 if(type==='In')return [mul(b.out[0],v.factor)];
 if(type==='Out')return [];
 if(type==='HeatX')return ins;
 if(type==='RStoic'){
  const extent=(id==='ASC'?feed.NiSO4/fn:-feed.HEX)*v.conversion/100;
  const out=add(sub(feed,asLiquid(extent)),{HEX:extent});
  if(!probe)requireState(out.WATER>=-1e-8,'结晶所需水量不足');return [out];
 }
 if(type==='FSplit')return [mul(feed,v.split/100),mul(feed,1-v.split/100)];
 if(b.outputs.length===2){
  const first=vec();
  for(const c of comps){
   const key=componentKey[c];
   let f=key&&Object.hasOwn(b.edits,key)?v[key]/100:frac(b,c);
   if(b.feed[c]<1e-13&&!(key&&Object.hasOwn(b.edits,key))){
    if(type==='Flash2'||type==='Column')f=0;
    else if(c==='HEX')f=id==='GUARD'?0:1;
    else f=frac(b,'WATER');
   }
   first[c]=feed[c]*Math.max(0,Math.min(1,f));
  }
  return [first,sub(feed,first)];
 }
 return [feed];
}
// Assemble y = A y + feed directly from each unit's linear transfer rules.
// NiSO4, hydrate and water share one system because of the crystal reaction.
function materialNetwork(bs,s){
 const names=bs.flatMap(b=>b.outputs),n=names.length;
 const hydrate=['NiSO4','HEX','WATER'];
 for(const group of [hydrate,...comps.filter(k=>!hydrate.includes(k)).map(k=>[k])]){
  const N=n*group.length,rhs=new Float64Array(N);
  const A=Array.from({length:N},(_,i)=>{const a=new Float64Array(N);a[i]=1;return a});
  const idx=(k,j)=>names.indexOf(k)+n*j;
  for(const b of bs){
   if(b.type==='In'){
    const m=massStep(b,[])[0];
    group.forEach((key,j)=>rhs[idx(b.outputs[0],j)]=m[key]);continue;
   }
   if(!b.outputs.length)continue;
   b.links.forEach((input,i)=>group.forEach((key,j)=>{
    const ins=b.links.map(()=>vec());ins[i][key]=1;
    const response=massStep(b,ins,true);
    b.outputs.forEach((k,h)=>group.forEach((c,l)=>A[idx(k,l)][idx(input,j)]-=response[h][c]));
   }));
  }
  const x=rhs.some(v=>v!==0)?linear(A,rhs):rhs;
  names.forEach((k,i)=>group.forEach((c,j)=>{
   const v=x[i+n*j];
   requireState(Number.isFinite(v)&&v>=-1e-7,k+' · '+c+' 流量不可行');
   s[k]={...s[k],[c]:Math.max(0,v)};
  }));
 }
}
function energyStep(b,ins,outs,p){
 const {type,spec:v}=b;
 if(type==='Out')return {states:[],energy:{}};
 const hi=sum(ins.map(i=>i.H)),a=ins[0],m=outs[0];
 let work=0,electric=0,internal=0,states;
 const state=(s,t,P,vf=0)=>{
  if(vf===1)requireState(Math.abs(total(s)-s.WATER-s.ACETONE)<1e-6,'蒸汽中包含非挥发组分');
  return {T:t,P,H:vf===1?hVapor(s,t,P):hLiquid(s,t,P,p),vf};
 };
 function match(s,H,P,ref){
  if(total(s)<1e-10){requireState(Math.abs(H)<1e-6,'零流量需要零热负荷');return state(s,ref.T,P)}
  if(ref.vf>0){
   const n=volatileMoles(s);
   requireState(n>0,'闪蒸缺少溶剂');
   return partial(s,P,H,p,n*Math.min(.99999,Math.max(.15,ref.vf*1.04)));
  }
  return {T:liquidTemperature(s,H,P,p,ref.T),P,H,vf:0};
 }
 if(type==='In')return {states:[state(m,v.T,v.P)],energy:{}};
 if(type==='Pump'||type==='Compr'){
  const machine={...p,pumpEff:v.pumpEff/100,isoEff:v.isoEff/100,mechEff:v.mechEff/100,motor:v.motor/100};
  requireState(type==='Pump'?a.vf<1e-6:a.vf>.999999,'入口相态不适用于该设备');
  const z=type==='Pump'?pump(m,a.T,a.P,v.P,machine):compress(a.T+273.15,a.P,v.P,acMoleFraction(m),volatileMoles(m),machine);
  work=z.gasKW;electric=z.electricKW;
  states=[type==='Pump'?match(m,hi+work,v.P,b.first):state(m,z.T-273.15,v.P,1)];
 }else if(type==='HeatX'){
  internal=v.duty;
  states=outs.map((s,i)=>match(s,ins[i].H+(i?internal:-internal),b.refs[i].P,b.refs[i]));
  requireState(ins[0].T>states[1].T&&states[0].T>ins[1].T,'换热器发生温度交叉，请调整热负荷');
 }else if(type==='Valve'){
  requireState(v.P<=a.P,'阀后压力高于阀前压力');
  states=[match(m,hi,v.P,b.first)];
 }else if(type==='Mixer'){
  states=[match(m,hi+v.Q,v.P,b.first)];
 }else if(type==='FSplit'){
  states=outs.map((s,i)=>({...a,H:a.H*(i?1-v.split/100:v.split/100)}));
 }else{
  states=outs.map((s,i)=>{
   const ref=b.refs[i];
   return state(s,b.edits.T??ref.T,b.edits.P??ref.P,ref.vf);
  });
 }
 const net=sum(states.map(i=>i.H))-hi;
 const duty=type==='Mixer'?v.Q:['Pump','Compr','Valve','FSplit','HeatX'].includes(type)?0:net;
 return {states,energy:{work,electric,internal,duty,residual:net-work-duty}};
}
function on(b,fn){
 try{return fn()}catch(err){throw Object.assign(Error(b.id+' · '+err.message),{unitId:b.id})}
}
function prepare(project){
 const {blocks,base,issues}=validate(project);
 const design=solve(project.route,project.params),{s,graph}=design.m,{states}=design.e;
 const sources=new Map(),edges=new Map();
 for(const edge of project.streams){
  const src=blocks[edge.source.unitId].outputs[+edge.source.port.slice(3)];
  sources.set(address(edge.target),src);edges.set(src,edge.id);
 }
 let changed=false;
 for(const u of project.units){
  const b=blocks[u.id];
  b.links=b.inputs.map((k,i)=>sources.get(b.id+'.in'+i));
  b.feed=add(...b.inputs.map(k=>s[k]));b.out=b.outputs.map(k=>s[k]);b.refs=b.outputs.map(k=>states[k]);b.first=b.refs[0];
  b.energy=graph[u.id]?.energy??{};b.defaults=settings(b,design.p);b.edits=u.spec;b.spec={...b.defaults,...b.edits};
  if(b.links.some((v,i)=>v!==b.inputs[i])||Object.keys(u.spec).some(k=>k!=='limit'))changed=true;
 }
 return {blocks,issues,design,edges,changed};
}
export function trial(project,id,prior){
 const {blocks,design}=prepare(project),b=blocks[id];
 requireState(b&&b.links.every(Boolean),'本机入口未接全');
 const source=prior?.raw??{s:design.m.s,states:design.e.states};
 return on(b,()=>{
  const ins=b.links.map(k=>source.s[k]),mass=massStep(b,ins),{states,energy}=energyStep(b,b.links.map(k=>source.states[k]),mass,design.p);
  return {defaults:b.defaults,mass:mass.map(total),inlet:ins.map(total),states,energy};
 });
}
export function compute(project){
 const {issues}=validate(project);
 if(issues.length)throw Error(issues[0].message);
 const {blocks,design,edges,changed}=prepare(project);
 const {p}=design,bs=Object.values(blocks),s={...design.m.s},states={...design.e.states};
 const inputs=bs.filter(b=>b.type==='In'),outputs=bs.filter(b=>b.type==='Out');
 let massSteps=0,heatSteps=0;
 if(changed){
  materialNetwork(bs,s);massSteps=1;
  for(const k of Object.keys(s)){
   const mass=total(design.m.s[k]);
   states[k]={...states[k],H:mass>1e-10?states[k].H*total(s[k])/mass:0};
  }
  // Evaluate fixed-temperature outlets before enthalpy-dependent devices.
  const ready=new Set(),pending=new Set(bs),ordered=[];
  while(pending.size){
   const next=[...pending].filter(b=>['In','Heater','Flash2','Column','RStoic','Sep'].includes(b.type)||b.links.every(k=>ready.has(k)));
   if(!next.length){ordered.push(...pending);break}
   for(const b of next){ordered.push(b);pending.delete(b);b.outputs.forEach(k=>ready.add(k))}
  }
  function iterateEnergy(){
   const max=140;
   for(let j=1;j<=max;j++){
    let err=0;
    for(const b of ordered)on(b,()=>{
      const data=energyStep(b,b.links.map(k=>states[k]),b.outputs.map(k=>s[k]),p);
      b.energy=data.energy;
      b.outputs.forEach((k,i)=>{
       const next=data.states[i];
       err=Math.max(err,Math.abs(states[k].H-next.H),Math.abs(states[k].T-next.T),Math.abs(states[k].P-next.P));
       states[k]=next;
      });
    });
    if(err<2e-7*Math.max(1,p.rate/1000))return j;
   }
   throw Error('能量回路未收敛，请检查分流和回流路径');
  }
  heatSteps=iterateEnergy();
 }
 const streams={},units={},warnings=changed?['改线或单机覆盖模式。进料、分离分率与相态以当前设计工况为基准，按新连接迭代，精馏塔不重新逐级拟合。']:design.warnings.map(x=>({fit:'主塔温度超出拟合区间',near:'出水丙酮接近研究比较值',water:'出水丙酮超出研究比较值',acid:'产品残酸偏高',si:'存在过饱和风险',approach:'换热温差低于目标'}[x.code]||x.code)+' '+(x.id||''));
 for(const [key,id] of edges){
  const st=states[key];requireState([st.H,st.P,st.T,total(s[key])].every(Number.isFinite),'非有限物流 '+id);
  streams[id]={...st,composition:s[key],flow:total(s[key]),temperatureK:st.T+273.15,pressurePa:st.P*1e5,massFlowKgPerS:total(s[key])/3600};
 }
 let work=0,duty=0,electric=0;
 for(const b of bs)on(b,()=>{
  const {id,links,outputs,type,energy}=b;
  const ins=links.map(k=>s[k]),outs=outputs.map(k=>s[k]);
  let balance;
  if(type!=='In'&&type!=='Out'){
   balance=closure(ins,outs,type==='RStoic');
   requireState(balance.pass,'物料或元素衡算不闭合');
   const residual=sum(outputs.map(k=>states[k].H))-sum(links.map(k=>states[k].H))-energy.work-energy.duty;
   requireState(Math.abs(residual)<1e-5*Math.max(1,p.rate/1000),'能量衡算不闭合');
   work+=energy.work;duty+=energy.duty;electric+=energy.electric;
  }
  if(b.spec.limit&&total(ins[0])>b.spec.limit)warnings.push(id+' 超出设定流量');
  units[id]={calculated:true,energy,balance,inlet:ins.map(total),mass:outs.map(total),defaults:b.defaults};
 });
 const feeds=inputs.flatMap(b=>b.outputs),sinks=outputs.flatMap(b=>b.links);
 const balance=closure(feeds.map(k=>s[k]),sinks.map(k=>s[k]));
 const residual=sum(sinks.map(k=>states[k].H))-sum(feeds.map(k=>states[k].H))-work-duty;
 requireState(balance.pass&&Math.abs(residual)<1e-5*Math.max(1,p.rate/1000),'全厂衡算未闭合');
 const prod=s[blocks.PRODUCT.links[0]],fresh=sum(feeds.map(k=>metal(s[k])));
 return {mode:changed?'network':'design',units,streams,warnings,balance,residual,electric,work,duty,massSteps,heatSteps,
  crystals:prod.HEX,recovery:100*ratio(prod.HEX*niHex,fresh),values:changed?null:design.values,raw:{s,states}};
}
