import {format,blueprint,validate,setupTypes,signature} from './flowsheet.js';
import {readProject,maxBytes} from './import.js';
const copy=structuredClone;
export function task(project,id,prior){
 const worker=new Worker(new URL('./flow-worker.js',import.meta.url),{type:'module'});
 const promise=new Promise((resolve,reject)=>{
  worker.onmessage=({data})=>{worker.terminate();data.error?reject(Object.assign(Error(data.error),{unitId:data.unitId})):resolve(data.result)};
  worker.onerror=e=>{worker.terminate();reject(Error(e.message||'计算模块加载失败'))};
  worker.postMessage({project,id,prior});
 });
 return {promise,worker};
}
export function workspace(route,types){
 const key='aura-nickel-editor-v1-'+route;
 let project=blueprint(route).project,revision=0,run={status:'idle'},job,history=[],redo=[],last,manifest;
 const sync=()=>{manifest=validate(project);setupTypes(manifest.blocks,types)};
 try{
  const saved=JSON.parse(localStorage.getItem(key));
  if(saved?.route===route){validate(saved);project=saved}
 }catch{console.warn('Invalid saved nickel workspace. Opening the reference design.')}
 sync();
 function state(){
  return {project:copy(project),revision,run,archive:last?[{}]:[],issues:manifest.issues,canUndo:!!history.length,canRedo:!!redo.length,canRun:!manifest.issues.length,workerBusy:!!job};
 }
 function apply(next,mode){
  validate(next);
  if(next.route!==route)throw Error('请切换到 '+next.route+' 再导入。');
  localStorage.setItem(key,JSON.stringify(next));
  if(mode==='undo'){redo.push(project);history.pop()}
  else{history.push(project);if(history.length>60)history.shift();if(mode==='redo')redo.pop();else redo=[]}
  if(signature(project)!==signature(next))run=last?.key===signature(next)?last.run:{status:'idle'};
  project=copy(next);revision++;sync();
 }
 function start(){
  if(!state().canRun)throw Error(manifest.issues[0].message);
  const runId=crypto.randomUUID();
  run={status:'running',runId};
  const current=job=task(project);
  current.promise.then(result=>{
   if(current!==job)return;
   job=null;run={runId,status:'completed',report:{status:'PASS',result,project:copy(project)}};
   last={key:signature(project),run};
  },err=>{
   if(current!==job)return;
   job=null;run={runId,status:'error',report:{status:'ERROR',message:err.message,unitId:err.unitId}};
  });
 }
 async function request(path,body){
  if(path==='/api/v3/workspace')return state();
  if(path==='/api/v3/thermo-options')return {options:[{id:'ni',label:'NiSO₄ · 12 组分'}],catalog:[]};
  if(path==='/api/v3/project/export')return copy(project);
  if(path==='/api/v3/run/cancel'){job?.worker.terminate();job=null;run={status:'cancelled'};return state()}
  if(job)throw Error('正在计算');
  if(path==='/api/v3/run')start();
  else if(path==='/api/v3/project/import')apply(body);
  else if(path==='/api/v3/command'){
   if(body.type==='undo'&&history.length)apply(history.at(-1),'undo');
   else if(body.type==='redo'&&redo.length)apply(redo.at(-1),'redo');
   else if(body.type==='set_project'){
    if(body.expectedRevision!==revision)throw Error('项目已变化');
    apply(body.project);
   }
  }else throw Error('当前操作仅适用于通用项目');
  return state();
 }
 async function load(file){
  if(file.size>maxBytes)throw Error('文件大于 12 MiB');
  const text=await file.text();
  if(text.trimStart().startsWith('{')){
   const p=JSON.parse(text);if(p.format===format){validate(p);return p}
  }
  const doc=readProject(text);
  if(doc.kind!=='JSON'&&!confirm(doc.kind+' · '+doc.route+' · 读入 '+doc.read.length+' 项，反算 '+doc.derived.length+' 项，沿用基准 '+doc.assumed.length+' 项。按该路线结构载入？'))return null;
  return blueprint(doc.route,doc.inputs).project;
 }
 if(!manifest.issues.length)start();
 return {request,load,get blocks(){return manifest.blocks},get baseline(){return manifest.base}};
}
