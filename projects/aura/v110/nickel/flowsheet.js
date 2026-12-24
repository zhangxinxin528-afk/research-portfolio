import {network} from './network.js';
import {parameters} from './inputs.js';
import {unitLabel} from './labels.js';

export const format='aura-nickel/flowsheet-1';
const layouts={
 ASC:[
 'FEED P-FHX P-MHX P-EV P-CW P-CH P-P M-AQ ASC FILTER',
 'PWOUT PW-P P-COND P-CMP - - S-SOL WASH W-DISS -',
 'MAKEUP M-SOL CW-REC CH-REC - PRODUCT DESOLV D-EVAP D-COND D-P',
 'SAC-P P-REC RECOV P-FEED GUARD COLLECT - - - -',
 'WREC W-HX S-AQ A-LET A-MHX EVAP AQ-CW AQ-CH AQ-P FINES',
 'WW-CW WW-P WWOUT PURGE A-CMP COND-W CW-P - - -'
 ],
 MVR:[
 'FEED FEED-HX E-BULK E-COOL B-P M-AQ ASC E-FIN E-P',
 'B-COND B-HX B-CMP - R-P COLLECT R-SPL GUARD FILTER',
 'W-COLL L-P L-COLL F-COND F-HX F-CMP2 F-CMP1 FINES PURGE',
 'W-SPL W-P W-DISS WASH DESOLV D-EVAP D-COND D-LIFT -',
 'WATOUT - - - PRODUCT'
 ]};
const labels={FEED:'硫酸镍原液',MAKEUP:'补加丙酮',PURGE:'排液',PRODUCT:'六水硫酸镍',WATOUT:'净出水',FINES:'细晶',WWOUT:'副塔出水',PWOUT:'预蒸发冷凝水'};
export const symbols={Mixer:'mixer',FSplit:'splitter',Flash2:'flash',Heater:'heater',HeatX:'heat_exchanger',RStoic:'cstr',Compr:'compressor',Pump:'pump',Sep:'solids_separator',Valve:'valve',Column:'distillation_column',In:'feed',Out:'product'};
export function blueprint(route,params={}){
 if(!Object.hasOwn(layouts,route))throw Error('未知路线');
 const p=parameters(params),blocks=network(route,p),ins={},outs={},places={};
 layouts[route].forEach((row,j)=>row.split(' ').forEach((id,i)=>places[id]=[i,j]));
 if(p.acContacts===2 && route==='ASC'){places.WDIS2=[9,1];places.WASH2=[8,2];places['D-COND']=[8,3];places['D-P']=[7,3]}
 for(const b of Object.values(blocks)){
  b.inputs.forEach((s,i)=>ins[s]={unitId:b.id,port:'in'+i});
  b.outputs.forEach((s,i)=>outs[s]={unitId:b.id,port:'out'+i});
 }
 for(const s of Object.keys(ins))if(!outs[s]){
  blocks[s]={id:s,type:'In',inputs:[],outputs:[s]};outs[s]={unitId:s,port:'out0'};
 }
 for(const s of Object.keys(outs))if(!ins[s]){
  blocks[s]={id:s,type:'Out',inputs:[s],outputs:[]};ins[s]={unitId:s,port:'in0'};
 }
 const units=Object.values(blocks).map(b=>{
  const [col,row]=places[b.id];
  const reverse=route==='ASC'?['P-CMP','P-COND','PW-P','PWOUT','COLLECT','GUARD','P-FEED','RECOV','P-REC','SAC-P','W-DISS','WASH']:['B-CMP','B-HX','B-COND','FILTER','GUARD','R-SPL','COLLECT','R-P','F-CMP1','F-CMP2','F-HX','F-COND','L-COLL','L-P'];
  return {id:b.id,tag:b.id,type:'ni_'+b.id,x:140+col*260,y:140+row*260,rotation:reverse.includes(b.id)?180:0,spec:{}};
 });
 const streams=Object.keys(outs).map(id=>({id,tag:id,source:outs[id],target:ins[id],waypoints:[]}));
 return {blocks,project:{format,route,name:'NiSO₄ · '+(route==='ASC'?'ASC 丙酮反溶剂':'MVR 水系结晶'),propertyMethod:'ni',compounds:['NiSO4','H2SO4','Water','Acetone','HEX','Co','Mg','Na','Fe','Al','Mn','Zn'],params:p,units,streams}};
}
export const label=b=>labels[b.id]||unitLabel(b);
export function setupTypes(blocks,types){
 for(const b of Object.values(blocks)){
  const icon=symbols[b.type],ports=[];
  for(const [side,names] of [['in',b.inputs],['out',b.outputs]]){
   const points=types[icon].ports.filter(p=>p.direction===side);
   names.forEach((s,i)=>{
    const point=points[i]||{x:-50,y:icon==='cstr'?-26:0,dx:-1,dy:0};
    ports.push({...point,name:side+i,direction:side,label:names.length>1?(b.type==='HeatX'?['热侧','冷侧'][i]:b.type==='Column'?['塔顶','塔底'][i]:b.type==='Flash2'?['汽','液'][i]:String(i+1)):''});
   });
  }
  types['ni_'+b.id]={label:label(b),code:b.type,ports,icon};
 }
}
const common={FEED:'rate Ni acid density Co Fe Mg Al Zn Mn Na',FILTER:'capture hold',DESOLV:'moisture',PRODUCT:'rate'};
const keys={
 ASC:{ASC:'endpoint ratio',MAKEUP:'blend','P-EV':'pre preP','P-CMP':'preOut','P-MHX':'preCond','A-CMP':'recycleOut',EVAP:'evapP evapVF evapTrim',GUARD:'guard',RECOV:'primary primaryRR primaryP solventFit',WREC:'secondary secondaryPurity secondaryP','S-AQ':'acPurge','S-SOL':'acWash ratio','M-SOL':'blend','W-DISS':'acLoss',WDIS2:'acLoss',WASH:'acDisplace acWash',WASH2:'acDisplace',DESOLV:'moisture solventResidue'},
 MVR:{ASC:'waterSLE waterNi waterAcid','E-BULK':'bulkT bulkSpec bulkNi bulkVF','B-CMP':'pressureSpec bulkOut','B-HX':'bulkLift','F-CMP1':'midP','F-CMP2':'finOut','E-FIN':'waterNi waterAcid','W-DISS':'waterLoss waterContacts',WASH:'waterWash waterDisplace','R-SPL':'waterPurge','W-SPL':'waterWash'}
};
export const designKeys=(r,id)=>(keys[r][id]||common[id]||'').split(' ').filter(Boolean);
const pressure=['出口压力','bar',.001,25],temp=['出口温度','°C',1,140],split=['第一出口分率','%',0,100];
export function controls(b){
 switch(b.type){
 case 'In':return {factor:['进料倍率','×',.01,10],T:['入口温度','°C',1,120]};
 case 'Out':return {limit:['流量预警上限','kg/h',0,1e8]};
 case 'Compr':return {P:pressure,isoEff:['等熵效率','%',40,100],mechEff:['机械效率','%',50,100],motor:['电机效率','%',50,100]};
 case 'Pump':return {P:pressure,pumpEff:['泵效率','%',40,100],motor:['电机效率','%',50,100]};
 case 'HeatX':return {duty:['交换热量','kW',0,1e7]};
 case 'Heater':return {T:temp,P:pressure};
 case 'Mixer':return {P:pressure,Q:['补热 / 冷却','kW',-1e6,1e6]};
 case 'Valve':return {P:pressure};
 case 'RStoic':return {conversion:[b.id==='ASC'?'溶解镍转化率':'晶体溶解率','%',0,100],T:temp};
 case 'FSplit':return {split};
 case 'Column':return {acetone:['塔顶丙酮分率','%',0,100],water:['塔顶水分率','%',0,100]};
 case 'Flash2':return {water:['水汽化率','%',0,100],T:temp};
 case 'Sep':return {solid:['首出口晶体分率','%',0,100],water:['首出口水分率','%',0,100],acetone:['首出口丙酮分率','%',0,100],T:temp};
 }
}
export const address=e=>e.unitId+'.'+e.port;
export function validate(project){
 const {route,params,units,streams}=project;
 if(project.format!==format || !Array.isArray(units)||!Array.isArray(streams))throw Error('不是 AURA 硫酸镍项目');
 const {blocks,project:base}=blueprint(route,params),used=new Set(),ids=new Set(),issues=[];
 const tag=u=>typeof u.tag==='string' && u.tag.trim() && u.tag.length<=48;
 if(units.length!==base.units.length||streams.length>base.streams.length)throw Error('设备数量与路线配置不一致');
 for(const u of units){
  if(!Object.hasOwn(blocks,u.id)||ids.has(u.id)||!tag(u)||u.type!=='ni_'+u.id||![u.x,u.y].every(x=>Number.isFinite(x)&&Math.abs(x)<1e6)||![0,90,180,270].includes(u.rotation)||!(.5<=(u.symbolScale??1)&&(u.symbolScale??1)<=3))throw Error('无效设备 '+u.id);
  ids.add(u.id);
  const c=controls(blocks[u.id]);
  for(const [k,v] of Object.entries(u.spec)){
   if(!Object.hasOwn(c,k)||!Number.isFinite(v)||v<c[k][2]||v>c[k][3])throw Error(u.id+' · '+k+' 超出范围');
  }
 }
 ids.clear();
 for(const st of streams){
  if(typeof st.id!=='string'||!/^[-A-Za-z0-9_]{1,60}$/.test(st.id)||st.id in Object.prototype||!tag(st)||ids.has(st.id)||!Array.isArray(st.waypoints)||st.waypoints.length>100||st.waypoints.some(p=>![p.x,p.y].every(Number.isFinite)))throw Error('无效物流');
  ids.add(st.id);
  if(st.source.unitId===st.target.unitId)throw Error('不能自连');
  for(const [end,dir] of [[st.source,'out'],[st.target,'in']]){
   const b=blocks[end.unitId];
   if(!b||!(dir==='in'?b.inputs:b.outputs).some((_,i)=>end.port===dir+i)||used.has(address(end)))throw Error('端口无效或已占用 '+address(end));
   used.add(address(end));
  }
 }
 for(const b of Object.values(blocks))for(const [dir,ports] of [['in',b.inputs],['out',b.outputs]])ports.forEach((s,i)=>{
  if(!used.has(b.id+'.'+dir+i))issues.push({unitId:b.id,message:b.id+' · '+(dir==='in'?'入口':'出口')+(i+1)+' 未连接，原物流 '+s});
 });
 if(!issues.length){
  for(const forward of [true,false]){
   const seen=new Set(Object.keys(blocks).filter(k=>blocks[k].type===(forward?'In':'Out')));
   for(let j=0;j<units.length;j++)for(const st of streams){
    const [a,b]=forward?[st.source,st.target]:[st.target,st.source];if(seen.has(a.unitId))seen.add(b.unitId);
   }
   for(const u of units)if(!seen.has(u.id))issues.push({unitId:u.id,message:u.id+' · 孤立回路，检查与进出料的连通性'});
  }
 }
 return {blocks,issues,base};
}
export function signature(p){
 return JSON.stringify([p.route,p.params,p.units.map(u=>[u.id,u.spec]),p.streams.map(s=>[s.id,s.source,s.target])]);
}
