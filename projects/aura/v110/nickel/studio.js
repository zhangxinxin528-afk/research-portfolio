import {workspace,task} from './workspace.js';
import {blueprint,controls,designKeys,label,address} from './flowsheet.js';
import {titles,choices,unit,scale,fields,enabled,metrics} from './labels.js';
import {domains} from './inputs.js';
import {TYPES} from '../workbench-symbols.js?v=ni1';
import {inspectorGroup} from '../workbench-panels.js';

const $=q=>document.querySelector(q);
const el=(tag,cls='',text='')=>{const x=document.createElement(tag);x.className=cls;x.textContent=text;return x};
const btn=(text,action,cls='ni-btn')=>{const x=el('button',cls,text);x.type='button';x.onclick=action;return x};
const f=(v,d=4)=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const row=(box,k,v)=>{const line=el('div','ni-pair');line.append(el('span','',k),el('b','',v));box.append(line)};
const hint=(box,text)=>box.append(el('p','ni-hint',text));
const options=(items,value)=>{const x=el('select');for(const [v,title] of items)x.add(new Option(title,v));x.value=value;return x};
function field(box,name,title,unitText,value,min,max,items,placeholder){
 const line=el('label','ni-field'),x=items?options(Object.entries(items),value):el('input');
 if(!items){
  x.type=min===undefined?'text':'number';if(x.type==='number'){x.min=min;x.max=max;x.step='any'}
  x.value=value??'';x.placeholder=placeholder??'';x.title=x.type==='number'?min+' – '+max:title;
 }
 x.name=name;x.setAttribute('aria-label',title);
 line.append(el('span','',title+(unitText?' · '+unitText:'')),x);box.append(line);return x;
}
function editDesign(container,keys,p){
 const edits=[];
 for(const k of keys){
  const domain=domains[k],fac=scale(k),val=p[k],x=field(container,k,titles[k],unit[k],typeof val==='number'?Number((val*fac).toPrecision(13)):val,domain[0]*fac,domain[1]*fac,choices[k]);
  x.required=true;
  const start=x.value;
  edits.push(next=>{if(x.value!==start)next[k]=typeof val==='number'?Number(x.value)/fac:x.value});
 }
 const update=()=>{const next={...p};edits.forEach(fn=>fn(next));for(const key of keys){const x=container.querySelector('[name="'+key+'"]');x.closest('label').hidden=!enabled(next,key)}};
 container.addEventListener('change',update);update();
 return next=>edits.forEach(fn=>fn(next));
}
const summary=(box,data)=>{
 if(!data)return;
 const e=data.energy;
 data.inlet.forEach((v,i)=>row(box,'入口 '+(i+1),f(v)+' kg/h'));
 data.mass.forEach((v,i)=>row(box,'出口 '+(i+1),f(v)+' kg/h'));
 if(e?.duty!==undefined){
  row(box,'净热负荷',f(e.duty)+' kW');row(box,'电功率',f(e.electric,6)+' kW');
  if(e.internal)row(box,'内部换热',f(e.internal)+' kW');
  if(data.balance)row(box,'质量残差',data.balance.mass.toExponential(2)+' kg/h');
  row(box,'能量残差',e.residual.toExponential(2)+' kW');
 }
};
export function mount(route){
 const runtime=workspace(route,TYPES);
 globalThis.auraRequest=runtime.request;
 document.body.classList.add('nickel-mode');
 document.title='NiSO₄ · '+route+' | AURA';
 $('.engine-badge').textContent='NiSO₄ · '+route;
 $('#project-properties span:nth-child(2)').firstChild.textContent='全流程设定';
 $('.library .panel-heading h2').textContent='硫酸镍结晶';
 $('#open-kinetics').hidden=true;
 $('#open-study').closest('details').hidden=true;
 $('#import-file').accept='.json,.bkp,.inp';
 $('#import').textContent='导入 JSON / BKP / INP';
 $('#export').textContent='导出项目 JSON';
 $('#template').value='nickel-'+route;
 $('#load-template').textContent='载入模板';
 $('#check').textContent='检查连接';
 $('#toggle-labels').classList.remove('active');
 const search=el('input','ni-search');search.type='search';search.placeholder='查找设备或编号';search.setAttribute('aria-label','查找设备或编号');
 $('#palette').before(search);
 function filter(){
  for(const x of $('#object-tree').children)x.hidden=!x.textContent.toUpperCase().includes(search.value.trim().toUpperCase());
 }
 search.oninput=filter;
 const tabs=el('nav','ni-switch');
 for(const [text,href] of [['通用','./simulator.html'],['ASC','?nickel=ASC'],['MVR','?nickel=MVR']]){
  const a=el('a',route===text?'current':'',text);a.href=href;tabs.append(a);
 }
 $('#undo').parentNode.before(tabs);
 const reset=btn('恢复基准',()=>{$('#template').value='nickel-'+route;$('#load-template').click()});
 tabs.after(reset);reset.classList.add('ni-reset');
 const ribbon=el('div','ni-summary');$('.drawing-toolbar').after(ribbon);
 function render(state,focus){
  filter();ribbon.replaceChildren();
  $('#thermo-summary').textContent='NiSO₄ · 12 组分';
  $('#sheet-summary').textContent=(state.project.units.length-(route==='ASC'?7:5))+' 台设备 · '+state.project.streams.length+' 条物流';
  $('#status-message').textContent='选设备拖动四角缩放 · 选物流改接 · 单机试算固定入口 · Ctrl + Z 撤销';
  const result=state.run.report?.result;
  const title=result?(result.mode==='design'?'设计工况':'改线 / 单机覆盖 · 设计分率'):state.run.status==='running'?'正在求解':state.run.status==='error'?'求解失败':'待求解';
  ribbon.append(btn(title,()=>$('#tab-balance').click(),'ni-mode'));
  if(result){
   for(const [k,v] of [['晶体',f(result.crystals,2)+' kg/h'],['镍回收率',f(result.recovery,2)+'%'],['泵与压缩机',f(result.electric,2)+' kW']]){const x=el('span','',k+' ');x.append(el('b','',v));ribbon.append(x)}
  }else if(state.issues.length||state.run.status==='error')ribbon.append(btn(state.issues[0]?.message||state.run.report.message,()=>$('#tab-issues').click(),'ni-problem'));
  else ribbon.append(el('span','',state.workerBusy?'正在核对物料与能量平衡':'输入或连接已更新，请运行流程'));
  const jump=options([['','定位设备…'],...state.project.units.map(u=>[u.id,u.tag+' · '+label(runtime.blocks[u.id])])],'');
  jump.setAttribute('aria-label','定位设备');jump.onchange=()=>{if(jump.value)focus('unit',jump.value);jump.value=''};ribbon.append(jump);
 }
 function inspector(ctx){
  const {panel,state,selection,save,focus,resize,rotate,remove,toast,fit}=ctx;
  const p=state.project,blocks=runtime.blocks,result=state.run.report?.result;
  const title=(a,b)=>{$('#inspector-title').textContent=a;$('#inspector-kind').textContent=b};
  const form=el('form','ni-form');panel.append(form);
  function apply(txt,fn){
   const b=el('button','ni-apply',txt);b.type='submit';form.append(b);
   form.onsubmit=async ev=>{ev.preventDefault();try{await fn()}catch(err){toast(err.message,true)}};
  }
  if(!selection){
   title('全流程设定',route);
   hint(form,'AURA 硫酸镍方程在浏览器内计算，无需 Aspen Plus。选中设备修改参数，拖动四角缩放。选中物流后可换接入口，或断开后从出口连到入口。');
   const edits=fields(route).map(({label,keys},j)=>editDesign(inspectorGroup(form,label,!j),keys,p.params));
   apply('保存工况并重算',async()=>{
    let next=structuredClone(p);edits.forEach(fn=>fn(next.params));
    if(['layout','columns','acContacts'].some(k=>next.params[k]!==p.params[k])){
     if(!confirm('配置改变将重建设备和连接，清除单机覆盖。可撤销。'))return;
     next=blueprint(route,next.params).project;
    }
    if(await save(next)){$('#run').click();fit()}
   });
   const link=el('a','ni-compare','打开原双路线对比工具 ↗');link.href='../../niso4-plant/nickel.html';link.target='_blank';link.rel='noopener';form.append(link);
   return;
  }
  if(selection.kind==='stream'){
   const s=p.streams.find(x=>x.id===selection.id),d=result?.streams[s.id];
   title(s.tag,'物流');
   const tag=field(form,'tag','物流名称','',s.tag);tag.required=true;tag.maxLength=48;
   const source=p.units.find(u=>u.id===s.source.unitId);
   row(form,'上游',source.tag+' · 出口 '+(+s.source.port.slice(3)+1));
   const entries=[];
   for(const u of p.units)if(u.id!==source.id)blocks[u.id].inputs.forEach((k,i)=>{
    const dst={unitId:u.id,port:'in'+i},a=address(dst);
    const used=p.streams.find(x=>address(x.target)===a&&x.id!==s.id);
    entries.push([a,u.tag+' · '+(i+1)+(used?' ⇄ '+used.tag:''),dst,used]);
   });
   const target=options(entries,address(s.target));target.setAttribute('aria-label','下游入口');form.append(el('span','','下游入口'),target);
   hint(form,'⇄ 表示入口已连接，应用后将两条物流的下游入口对调。');
   apply('应用连接',async()=>{
    const [,,dst,used]=entries.find(a=>a[0]===target.value),next=structuredClone(p);
    if(used){const other=next.streams.find(x=>x.id===used.id);other.target={...s.target};other.waypoints=[]}
    Object.assign(next.streams.find(x=>x.id===s.id),{target:dst,waypoints:[],tag:tag.value.trim()});await save(next);
   });
   form.append(btn('断开此物流',remove,'ni-btn ni-danger'));
   if(d){for(const [k,v] of [['流量',f(d.flow)+' kg/h'],['温度',f(d.T)+' °C'],['绝压',f(d.P,6)+' bar'],['焓流',f(d.H)+' kW'],['汽相摩尔分率',f(d.vf)]])row(form,k,v);
    const g=inspectorGroup(form,'组分 · kg/h',true);for(const [k,v] of Object.entries(d.composition))row(g,k,f(v,7))}
   return;
  }
  const u=p.units.find(x=>x.id===selection.id),b=blocks[u.id],data=result?.units[u.id];
  title(u.tag,b.type);
  form.append(el('b','ni-title',u.id+' · '+label(b)),resize(u));
  const tools=el('div','ni-tools');tools.append(btn('旋转 90°',rotate),btn('居中查看',()=>focus('unit',u.id)));form.append(tools);
  const tag=field(form,'tag','设备名称','',u.tag);tag.required=true;tag.maxLength=48;
  const keys=designKeys(route,u.id);
  const design=keys.length?editDesign(inspectorGroup(form,'工艺设定',true),keys,p.params):()=>{};
  const group=inspectorGroup(form,'单机设定',!keys.length||!!Object.keys(u.spec).length);
  const inputs={};
  for(const [k,[name,units,min,max]] of Object.entries(controls(b))){
   const val=data?.defaults?.[k];
   inputs[k]=field(group,k,name,units,u.spec[k],min,max,null,Number.isFinite(val)?String(+val.toPrecision(8)):'自动');
  }
  hint(group,'留空沿用设计值。填写后以该设备设定为准，按现有连接迭代，分离按设计分率计算。');
  group.append(btn('清空覆盖值',()=>{for(const x of Object.values(inputs))x.value=''}));
  function edited(){
   const next=structuredClone(p),edit=next.units.find(x=>x.id===u.id);
   design(next.params);edit.tag=tag.value.trim();edit.spec={};
   for(const [k,x] of Object.entries(inputs))if(x.value!=='')edit.spec[k]=+x.value;
   return next;
  }
  const trialBox=el('div','ni-sample');
  const local=btn('单机试算',async()=>{
   if(!form.reportValidity())return;
   trialBox.replaceChildren(el('span','','正在试算…'));local.disabled=true;
   try{
    const calc=await task(edited(),u.id,result).promise;
    trialBox.replaceChildren();hint(trialBox,result?'单机试算 · 固定当前入口，不写入全流程结果':'单机试算 · 采用设计入口，不写入全流程结果');
    summary(trialBox,calc);calc.states.forEach((s,i)=>row(trialBox,'出口 '+(i+1),f(s.T)+' °C · '+f(s.P)+' bar'));
   }catch(e){trialBox.textContent=e.message}finally{local.disabled=false}
  });
  const commands=el('div','ni-tools');commands.append(local,btn('保存设定',()=>{if(form.reportValidity())save(edited())}));form.append(commands);
  apply('保存并求解全流程',async()=>{if(await save(edited()))$('#run').click()});
  form.append(trialBox);
  const ports=inspectorGroup(form,'进出口 · 点击物流改线',true);
  for(const [side,names] of [['source',b.outputs],['target',b.inputs]])names.forEach((name,i)=>{
   const key=side==='source'?'out':'in',edge=p.streams.find(s=>s[side].unitId===u.id&&s[side].port===key+i);
   const nameText=(key==='out'?'出口 ':'入口 ')+(i+1)+' · ';
   if(edge)ports.append(btn(nameText+edge.tag+' ↗',()=>focus('stream',edge.id),'ni-link'));
   else {
    const original=runtime.baseline.streams.find(s=>s[side].unitId===u.id&&s[side].port===key+i);
    ports.append(btn(nameText+'未连接 · 恢复 '+name,()=>{
     const next=structuredClone(p);
     if(next.streams.some(x=>x.id===original.id||address(x.source)===address(original.source)||address(x.target)===address(original.target)))return toast('原端口已占用，请先断开相关物流',true);
     next.streams.push(original);save(next);
    },'ni-link ni-danger'));
   }
  });
  if(data)summary(inspectorGroup(form,'已求解 · 设备结果',true),data);
 }
 function dock(box,key,state,focus){
  const p=state.project,r=state.run.report?.result;
  if(key==='issues'){
   for(const issue of state.issues)box.append(btn(issue.message,()=>focus('unit',issue.unitId),'issue-item'));
   if(state.run.status==='error'){const e=state.run.report;box.append(btn(e.message,()=>{if(e.unitId)focus('unit',e.unitId)},'issue-item ni-danger'))}
   else if(!state.issues.length)hint(box,'端口已接全，所有设备均有进出料路径。');
   for(const w of r?.warnings||[])hint(box,w);
   return;
  }
  if(key==='balance'){
   if(!r)return hint(box,'运行流程后查看全厂结果。');
   const area=el('div','ni-balance');box.append(area);
   row(area,'质量残差',r.balance.mass.toExponential(3)+' kg/h');row(area,'能量残差',r.residual.toExponential(3)+' kW');
   row(area,'净外部热负荷',f(r.duty)+' kW');row(area,'轴功传入流体',f(r.work)+' kW');
   if(r.values)for(const [k,[name,u,d]] of Object.entries(metrics))if(Number.isFinite(r.values[k]))row(area,name,f(r.values[k]*(u==='%'?100:1),d)+' '+u);
   if(!r.values)row(area,'物料 / 能量迭代',r.massSteps+' / '+r.heatSteps);
   for(const text of r.warnings)hint(box,text);
   return;
  }
  const stream=key==='streams',table=el('table','data-table'),head=table.createTHead().insertRow();
  table.setAttribute('translate','no');
  for(const h of stream?['物流','上游','下游','流量 kg/h','温度 °C','绝压 bar','NiSO₄ kg/h','晶体 kg/h','水 kg/h','丙酮 kg/h']:['设备','类型','热负荷 kW','电功率 kW','内部换热 kW','质量残差 kg/h','能量残差 kW'])head.append(el('th','',h));
  const body=table.createTBody();
  for(const x of p[key]){
   const d=r?.[key][x.id],tr=body.insertRow(),e=d?.energy;
   tr.insertCell().append(btn(x.tag,()=>focus(stream?'stream':'unit',x.id),'ni-link'));
   const cells=stream?[x.source.unitId,x.target.unitId,d?.flow,d?.T,d?.P,...['NiSO4','HEX','WATER','ACETONE'].map(k=>d?.composition[k])]:[label(runtime.blocks[x.id]),e?.duty,e?.electric,e?.internal,d?.balance?.mass?.toExponential(2),e?.residual?.toExponential(2)];
   for(const c of cells)tr.insertCell().textContent=typeof c==='string'?c:f(c,5);
  }
  box.append(table);
 }
 const language={getItem:()=>localStorage.getItem('aura-ni-language')||'zh',setItem:(_,lang)=>localStorage.setItem('aura-ni-language',lang)};
 const confirmReset=()=>confirm('恢复 '+route+' 基准参数和原始连接？可撤销。');
 return {render,inspector,dock,language,confirmReset,load:runtime.load,baselineReset:()=>blueprint(route).project,original:(end)=>runtime.baseline.streams.find(s=>address(s.source)===address(end))};
}
