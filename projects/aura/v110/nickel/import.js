// Read a narrowly defined Aspen Plus text input family. No execution of
// embedded code, no result tables, no transfers and no directory lookups.
import {parameters,defaults} from './inputs.js';
import {AW,MW,fn,ids,comps,metals,vec,total,mol,metal,niMolal,acidMolal} from './chemistry.js';
import {network} from './network.js';
import {material} from './material.js';
import {requireState,clip} from './math.js';
export const format='aura-nickel/1';
export const maxBytes=12*1024*1024;
export function serialize(p,route){
  requireState(route==='ASC'||route==='MVR','Unknown route');
  return JSON.stringify({format,route,inputs:parameters(p)},null,2);
}
const num='([-+]?(?:[0-9]+\\.?[0-9]*|\\.[0-9]+)(?:E[+-]?\\d+)?)';
const rx=body=>new RegExp(body+num+'(?= |$)');
const tidy=s=>s.replace(/\s+/g,' ').trim();
const close=(v,t,eps=1e-6)=>Math.abs(v-t)<eps;
const rounded=(v,d=8)=>Number(v.toFixed(d));
function value(s,re,label){
  const found=re.exec(s||'');
  requireState(found && Number.isFinite(Number(found[1])),'缺少可识别的输入 · '+label);
  return Number(found[1]);
}
function attr(s,k){return value(s,rx('(?:^| )'+k+'='),k);}
function setOnce(o,k,v){requireState(!Object.hasOwn(o,k),'重复的输入记录 · '+k);o[k]=v;}
function sections(data,bkp){
  const blocks=Object.create(null),streams=Object.create(null),links=Object.create(null);
  let fit='',props='';
  if(bkp){
    requireState(/^MM +"41\.0"/.test(data),'仅支持当前系列的 Aspen Plus 41.0 文本备份。');
    const parts=data.split('?');
    const usesMet=parts.some((tag,i)=>tag.length<70&&tidy(tag)==='SETUP "UNITS-SET" SET1'&&/BASESET\s*=\s*MET\b/.test(parts[i+1]));
    const okUnits=body=>body.includes('METCBAR_MOLE')||(usesMet&&body.includes('SET1_MOLE'));
    for(let i=0;i<parts.length-1;i++){
      const tag=parts[i].length<150?tidy(parts[i]).replaceAll('"',''):'';
      if(!/^(BLOCK |STREAM MATERIAL |FLOWSHEET GLOBAL$|PROPERTIES MAIN$|PROPERTIES PARAMETERS BINARY T-DEPENDENT NRTL-1$)/.test(tag))continue;
      const clean=tidy(parts[i+1]).replace(/DESCRIPTION DESCRIPTION = "[^"]*"/g,'').replaceAll('"','');
      const body=tidy(clean.replace(/ <[-\d]+>/g,'').replace(/ *= */g,'='));
      const [key,type,id,...rest]=tag.split(' ');
      if(key==='BLOCK' && !rest.length && id){
        requireState(okUnits(body)&&!/(?:^| )(?:PRES|PRES1|PRES-HOT|PRES-COLD) = [^ ]+ <20> (?!<5>)/.test(clean)&&
          !/ TEMP = [^ ]+ <22> (?!<4>)/.test(clean),'单位不匹配 · '+id);
        setOnce(blocks,id,{type,body});
      }else if(key==='STREAM'&&['FEED','MAKEUP'].includes(id)){
        requireState(okUnits(body) && !/ FLOW=[^ ]+ (?!<-89> <3>)/.test(clean.replace(/ *= */g,'=')),'进料必须采用 kmol/h');
        setOnce(streams,id,body);
      }else if(key==='FLOWSHEET'){
        for(const m of body.matchAll(/BLOCK BLKID=([^ ]+) [^\\]*? IN=\( ([^()]+?) \) OUT=\( ([^()]+?) \)/g)){
          const names=s=>s.split(' ').filter((_,j)=>!(j%2));
          setOnce(links,m[1],[names(m[2]),names(m[3])]);
        }
      }else if(tag==='PROPERTIES MAIN')props=body;
      else if(tag.endsWith(' NRTL-1'))fit=body;
    }
  }else{
    requireState(/^IN-UNITS\s+MET\s+PRESSURE=bar\s+TEMPERATURE=C\b/m.test(data),'只接受 MET、bar、°C 格式的 INP。');
    const records=data.replace(/^\s*;[^\n]*/gm,'').replace(/&\s*\r?\n\s*/g,' ').split(/\n(?=[A-Z])/);
    for(const text of records){
      const body=tidy(text.replace(/DESCRIPTION\s+'[^']*'/g,'').replace(/\s*=\s*/g,'='));
      const [key,id,type]=body.split(' ');
      if(key==='BLOCK'&&id&&type)setOnce(blocks,id,{type,body});
      if(key==='STREAM'&&['FEED','MAKEUP'].includes(id))setOnce(streams,id,body);
      if(key==='FLOWSHEET')for(const row of body.split(' BLOCK ').slice(1)){
        const pair=/^(\S+) IN=(.+?) OUT=(.*)$/.exec(row);
        requireState(pair,'无法识别 INP 的流程连接。');
        setOnce(links,pair[1],[pair[2].split(' '),pair[3].split(' ')]);
      }
      if(key==='PROPERTIES')props=body;
      if(key==='PROP-DATA'&&id==='NRTL-1')fit=body;
    }
  }
  requireState(props.includes('ENRTL-RK') && streams.FEED && blocks.ASC && blocks.FILTER && blocks.DESOLV,'仅支持 AURA 的硫酸镍六水合物结晶系列。');
  const ac=!!blocks.RECOV,route=ac?'ASC':'MVR',p=ac?{columns:blocks.WREC?2:1,acContacts:blocks.WASH2?2:1}:{layout:blocks['E-COOL']?'dual':'warm'};
  const graph=network(route,p);
  const excluded=[];
  if(!ac)for(const id of ['Q01','Q02','Q05','Q06']){
    if(blocks[id]?.type==='HEATER'&&links[id]?.[0].join()===id+'I'&&links[id]?.[1].join()===id+'O'){
      excluded.push(id);delete blocks[id];delete links[id];
    }
  }
  const same=(a,b)=>a.slice().sort().join()===b.slice().sort().join();
  requireState(same(Object.keys(graph),Object.keys(blocks))&&same(Object.keys(graph),Object.keys(links)),'流程拓扑或设备集合不在已支持的系列中。');
  for(const [id,b] of Object.entries(graph)){
    const [ins,outs]=links[id],expect={Column:'RADFRAC',Valve:'HEATER'}[b.type]||b.type.toUpperCase();
    requireState(expect===blocks[id].type&&same(ins,b.inputs)&&same(outs,b.outputs),'设备类型或连接不匹配 · '+id);
    if(expect==='RSTOIC'){
      const body=blocks[id].body;
      const forward=id==='ASC';
      const need=forward?['7786814 MIXED -1','WATER MIXED -6','10101970 CISOLID 1']:
        ['10101970 CISOLID -1','7786814 MIXED 1','WATER MIXED 6'];
      let actual=[];
      if(bkp){
        actual=[...body.matchAll(/STOIC-CID1?=(\S+) STOIC-SSID1?=(\S+) COEF1?=(\S+)/g)]
          .map(([,cid,sub,x])=>cid+' '+sub+' '+Number(x));
      }else{
        const eq=body.match(/ STOIC 1 (.+?) CONV /)?.[1];
        let sub;
        if(eq)for(const term of eq.split(' / ')){
          const parts=term.split(' ');
          if(parts.length===3)sub=parts.shift();
          actual.push(parts[0]+' '+sub+' '+Number(parts[1]));
        }
      }
      requireState(same(actual,need)&&attr(body,'TEMP')===25,'六水合物反应计量或反应温度不匹配 · '+id);
    }
  }
  function stream(key){
    const body=streams[key]||'',st=vec();
    requireState(body.includes('MOLE-FLOW')&&attr(body,'TEMP')===25 && !body.includes('MASS-FLOW'),'缺少常温摩尔流量 · '+key);
    const rows=bkp?body.matchAll(new RegExp('SSID1=MIXED CID=([^ ]+) FLOW='+num,'g')):
      body.split('MOLE-FLOW ')[1].split('SUBSTREAM')[0].matchAll(new RegExp('(?:^|/ )([^ ]+) '+num,'g'));
    const seen=new Set();
    for(const [,name,n] of rows){
      const c=comps[ids.indexOf(name)];
      requireState((!!c||Number(n)===0)&&Number(n)>=0&&!seen.has(name),'未知、重复或负值组分 · '+name);
      seen.add(name);
      if(c)st[c]=Number(n)*MW[c];
    }
    requireState(st.WATER>0&&st.HEX===0,'进料无效 · '+key);
    return st;
  }
  function get(id,k){
    const s=blocks[id].body;
    if(!bkp){
      if(k==='CONV')return value(s,rx(' CONV 1 (?:CISOLID 10101970|MIXED 7786814) '),id);
      if(k==='PRES1')return value(s,rx(' P-SPEC 1 '),id);
      if(k==='FEED-STAGE')return value(s,rx(' FEEDS (?:PUMPED|W-PRE) '),id);
      if(k==='VALUE')return attr(s,id==='A-MHX'?'DUTY':'T-HOT');
      if(k.startsWith('BASIS-'))k=k.replace('BASIS-','MOLE-');
    }
    return attr(s,k);
  }
  const split=(id,sid)=>value(blocks[id].body,rx(bkp?' SID='+sid+' FRAC=':' FRAC '+sid+' '),id);
  function cut(id,key,name,solid=false){
    const phase=solid?'CISOLID':'MIXED',body=blocks[id].body;
    if(bkp)return value(body,rx(' PARAM-STREAM='+key+' SUBSTREAM='+phase+' COMPS='+name+' FRACS='),id+' / '+name);
    const x=body.split('FRAC STREAM='+key+' SUBSTREAM='+phase+' COMPS=')[1];
    requireState(x,'无分离规格 · '+id);
    const [list,v]=x.split(' FRACS='),j=list.split(' ').indexOf(name);
    requireState(j>=0&&v&&Number.isFinite(Number(v.split(' ')[j])),'无分离规格 · '+id+' / '+name);
    return Number(v.split(' ')[j]);
  }
  function solventFit(){
    let coeff;
    if(bkp)coeff=Array.from({length:10},(_,i)=>attr(fit,'UVAL'+(i+1)));
    else{
      const row=(a,b)=>fit.split('BPVAL '+a+' '+b+' ')[1]?.split(' ').slice(0,6).map(Number);
      const a=row('ACETONE','WATER'),b=row('WATER','ACETONE');
      requireState(a&&b&&a[2]===b[2]&&a[3]===b[3],'找不到成对的 NRTL-1 参数。');
      coeff=[a[0],b[0],a[1],b[1],a[2],a[3],a[4],b[4],a[5],b[5]];
    }
    const match=arr=>arr.every((v,i)=>close(coeff[i],v,1e-5));
    if(match([-70.690507,81.462249,4120.536877,-4758.873114,.3,0,10.14899,-11.276536,0,0]))return 'joint';
    if(match([-3.0768,7.9385,1203.7292,-2099.6736,.3,0,0,0,0,0]))return 'legacy';
    throw new Error('暂不支持这组丙酮–水 NRTL 系数。');
  }
  return {ac,route,p,stream,get,split,cut,solventFit,blocks,bkp,excluded};
}
// Work from specified stoichiometry, component splits and external flows.
// Do not use the design text, tear-stream guesses or last simulation results.
function identify(d){
  const {ac,route,p,stream,get,split,cut,solventFit,blocks,bkp}=d;
  const feed=stream('FEED'),litres=total(feed)/defaults.density;
  for(const key of metals)p[key]=rounded(metal(feed,key)/litres*1e6,4);
  p.acid=rounded(feed.H2SO4/MW.H2SO4*1000/litres);
  requireState(feed.ACETONE===0&&feed.NiSO4>0&&feed.H2SO4>0,'不支持含溶剂进料或缺少主盐与酸的原液。');
  const cmp=ac?'P-CMP':'B-CMP';
  p.isoEff=get(cmp,'SEFF');p.mechEff=get(cmp,'MEFF');
  p.pumpEff=get(ac?'P-FEED':'B-P','EFF');
  const v=get('ASC','CONV'),f=cut('FILTER','WETCAKE','7786814');
  p.capture=cut('FILTER','WETCAKE','10101970',true);
  requireState(v>0&&v<1&&f>0&&f<1&&close(f,cut('FILTER','WETCAKE','WATER'))&&close(f,cut('FILTER','WETCAKE','SULFURIC')),'过滤器和结晶转化率不相容。');
  const two=p.acContacts===2,loss=get('W-DISS','CONV'),end=two?'W-CAKE1':'WASHED';
  const purge=1-(ac?split('S-AQ','AQREC'):split('R-SPL','R-LOW'));
  if(ac){
    p.acPurge=purge;p.guard=cut('GUARD','FINES','WATER');
    p.acDisplace=rounded(1-cut(two?'WASH2':'WASH','WASHED','SULFURIC'));
    if(two)requireState(close(loss,get('WDIS2','CONV')),'两级洗涤的溶损率不同。');
    p.acLoss=rounded(1-(1-loss)**p.acContacts);
    p.pre=rounded(get('P-EV','VFRAC')*mol(feed)*MW.WATER/feed.WATER);
    p.preP=get('P-EV','PRES');p.preOut=get('P-CMP','PRES');p.preCond=get('P-MHX','VALUE');
    p.recycleOut=get('A-CMP','PRES');p.evapP=get('EVAP','PRES');p.evapVF=get('EVAP','VFRAC');
    p.primaryP=get('RECOV','PRES1');p.primaryRR=get('RECOV','BASIS-RR');
    p.solventFit=solventFit();
    if(p.columns===2)p.secondaryP=get('WREC','PRES1');
    for(const id of (p.columns===2?['RECOV','WREC']:['RECOV'])){
      requireState(get(id,'NSTAGE')===20&&get(id,'FEED-STAGE')===(id==='RECOV'?12:10)&&
        close(get(id,'DP-STAGE'),id==='RECOV'?.005:.02/19)&&blocks[id].body.includes('CONDENSER=TOTAL')&&
        blocks[id].body.includes('REBOILER=KETTLE'),'不支持该塔配置 · '+id);
    }
  }else{
    p.waterPurge=purge;p.waterContacts=2;
    p.waterLoss=rounded(1-Math.sqrt(1-loss));
    p.waterDisplace=rounded(1-Math.sqrt(cut('WASH','WASHED','SULFURIC')));
    p.bulkSpec='vapor';p.pressureSpec='fixed';p.waterSLE='specified';
    p.bulkT=get('E-BULK','TEMP');p.bulkVF=get('E-BULK','VFRAC');
    p.bulkLift=rounded(get('B-HX','TEMP')-p.bulkT,6);p.bulkOut=get('B-CMP','PRES');
    if(p.layout==='dual'){p.midP=get('F-CMP1','PRES');p.finOut=get('F-CMP2','PRES');}
  }
  // With the fixed SEP ratios read from the deck the nonvolatile balance is
  // linear. Two counter-current contacts require an internal wash return.
  const mother=vec();
  let gross;
  for(const [key,cid] of [['NiSO4','7786814'],['H2SO4','SULFURIC']]){
    const ni=key==='NiSO4',motherPart=ni?1-v:1,dissolved=ni?v*p.capture*loss:0;
    const wet=motherPart*f,r1=cut('WASH',end,cid);
    let retained=(wet+dissolved)*r1,diss=dissolved;
    if(two){
      const r2=cut('WASH2','WASHED',cid),second=dissolved*(1-loss);
      retained=r2*(retained+second)/(1-r1*(1-r2));
      diss+=second;
    }
    const back=ac?(1-purge)*(1-p.guard)*(motherPart+diss-retained):
      (1-purge)*(motherPart-wet)+wet+diss-retained;
    requireState(back>=0&&back<1,'循环物料衡算无解 · '+cid);
    const incoming=feed[key]/(1-back);
    mother[key]=incoming*motherPart;
    if(ni)gross=incoming*v/fn;
  }
  const production=gross*p.capture*(1-loss)**(two?2:1);
  p.rate=close(production,Math.round(production),.001)?Math.round(production):rounded(production,4);
  const liquor=gross*p.capture*defaults.hold/f;
  if(ac){
    const c=1e6*metal(mother)/liquor;
    p.endpoint=close(c,Math.round(c),.05)?Math.round(c):rounded(c,4);
  }else{
    const trace=total(feed)-feed.NiSO4-feed.H2SO4-feed.WATER;
    mother.WATER=liquor-total(mother)-trace*mother.H2SO4/feed.H2SO4;
    p.waterNi=rounded(niMolal(mother),6);
    p.waterAcid=rounded(acidMolal(mother),6);
  }
  const derived=['rate',...metals,'acid',...(ac?['endpoint','acLoss','acDisplace','pre','primary']:['waterNi','waterAcid','waterDisplace','waterLoss','bulkLift'])];
  const checks={feed:total(feed),conversion:v,filter:f};
  if(ac){
    const makeup=stream('MAKEUP');
    const mixed=mol(makeup)+get('RECOV','BASIS-D')+(p.columns===2?get('WREC','BASIS-D'):0);
    const p0=parameters(p);
    const frac=.784*p0.blend/(.784*p0.blend+.997*(1-p0.blend));
    const input=mixed/(1/MW.ACETONE+(1/frac-1)/MW.WATER);
    const washGuess=input/frac*split('S-SOL','WASHIN')/gross/p.capture;
    p.acWash=close(washGuess,defaults.acWash,.0004)?defaults.acWash:rounded(washGuess,5);
    derived.push('acWash');
    // Match the explicit makeup stream with a scalar inverse solve. A
    // confirmation solve subsequently checks the recorded D specification.
    const multiplier=p.columns===2?purge+(1-purge)*(1-p0.secondary):1;
    const slope=multiplier*input;
    const estimate=1-(makeup.ACETONE-input*p.guard-p.rate*p0.solventResidue)/slope;
    let x=clip(estimate,.970001,.999989),prev,prevF;
    for(let i=0;i<6;i++){
      const m=material('ASC',parameters({...p,primary:x}));
      const err=m.s.MAKEUP.ACETONE-makeup.ACETONE;
      if(Math.abs(err)<1e-7*Math.max(1,p.rate/1000))break;
      const next=i?x-err*(x-prev)/(err-prevF):x+err/slope;
      requireState(Number.isFinite(next)&&i!==5,'无法从补加物流反算主塔回收率。');
      prev=x;prevF=err;x=clip(next,.97,.99999);
    }
    checks.inferredRecovery=x;
    // Snap only to documented design setpoints within the numerical
    // uncertainty of this inverse calculation. Report the unsnapped value.
    const setpoints=[defaults.primary,.999,.99977,.99981,.99985];
    p.primary=setpoints.find(y=>close(x,y,1e-6))??rounded(x,10);
    checks.distillate=get('RECOV','BASIS-D');
    checks.makeup=makeup.ACETONE;
    if(p.columns===2)checks.secondaryD=get('WREC','BASIS-D');
  }
  const inputs=parameters(p),m=material(route,inputs);
  checks.feedError=total(m.s.FEED)/checks.feed-1;
  if(ac){
    checks.distillateError=mol(m.s.ACDIST)/checks.distillate-1;
    checks.makeupError=m.s.MAKEUP.ACETONE-checks.makeup;
    if(p.columns===2)checks.secondaryError=mol(m.s.SACD)/checks.secondaryD-1;
  }
  requireState(Math.abs(checks.feedError)<.002&&Math.abs(checks.distillateError??0)<.002&&Math.abs(checks.secondaryError??0)<.02,'重建后进料或馏出量与文件规格不一致，请检查模型版本和外部设计条件。');
  const read=Object.keys(p).filter(k=>!derived.includes(k));
  return {route,inputs,read,derived,checks,kind:bkp?'BKP':'INP',assumed:Object.keys(defaults).filter(k=>!Object.hasOwn(p,k)),units:Object.keys(blocks).length,excluded:d.excluded};
}
export function readProject(text){
  requireState(typeof text==='string'&&text.length<=maxBytes,'文件大于 12 MiB。');
  const input=text.replace(/^\uFEFF/,'').trimStart();
  if(input.startsWith('{')){
    let data;
    try{data=JSON.parse(input);}catch{throw new RangeError('项目 JSON 无法解析。');}
    requireState(data?.format===format&&['ASC','MVR'].includes(data.route)&&data.inputs&&
      Object.keys(defaults).every(k=>Object.hasOwn(data.inputs,k)),'需要完整的 AURA Nickel v1 项目。');
    return {kind:'JSON',route:data.route,inputs:parameters(data.inputs),read:Object.keys(defaults),derived:[],assumed:[],checks:{}};
  }
  const bkp=input.startsWith('MM ');
  requireState(bkp||/^IN-UNITS\b/m.test(input),'请选择本项目的文本 BKP、INP 或 AURA JSON。');
  return identify(sections(input,bkp));
}
