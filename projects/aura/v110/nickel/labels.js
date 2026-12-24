import {defaults,domains} from './inputs.js';
export const names={ASC:'丙酮反溶剂',MVR:'水系 MVR'};
export const titles={
 rate:'干晶体产量',Ni:'镍 Ni',Co:'钴 Co',Mg:'镁 Mg',Na:'钠 Na',Fe:'铁 Fe',Al:'铝 Al',Mn:'锰 Mn',Zn:'锌 Zn',acid:'进料硫酸',density:'进料密度',
 capture:'晶体捕集率',hold:'滤饼持液比',moisture:'产品游离水',solventResidue:'产品残留丙酮',
 endpoint:'母液残镍',pre:'预蒸发除水率',acPurge:'塔底排放率',ratio:'丙酮 / 进料水',blend:'丙酮体积分数',
 acContacts:'洗涤级数',acDisplace:'每级置换率',acLoss:'总溶损率',acWash:'洗液 / 捕集晶体',guard:'保护过滤器带液',
 evapVF:'循环蒸发汽化率',primary:'主塔丙酮回收率',secondary:'副塔丙酮回收率',secondaryPurity:'副塔馏出液纯度',columns:'精馏配置',primaryRR:'主塔摩尔回流比',
 solventFit:'溶剂物性',primaryP:'主塔顶压',secondaryP:'副塔顶压',preP:'预蒸发压力',evapP:'循环蒸发压力',
 preOut:'预蒸发压缩机出口',recycleOut:'循环压缩机出口',preCond:'预蒸发冷凝液温度',evapTrim:'循环补热',
 waterAcid:'母液硫酸',waterNi:'母液硫酸镍',waterSLE:'母液终点',waterPurge:'滤液排放率',
 waterLoss:'每级溶损率',waterDisplace:'每级置换率',waterContacts:'洗涤级数',waterWash:'每级洗液 / 晶体',
 bulkNi:'热段硫酸镍',bulkSpec:'热段控制方式',bulkVF:'热段汽化率',bulkT:'热段蒸发温度',bulkLift:'热段冷凝温升',bulkOut:'热段压缩机出口',pressureSpec:'热段排压',finOut:'冷段末级出口',layout:'蒸发配置',
 isoEff:'压缩机等熵效率',mechEff:'机械效率',motor:'电机效率',pumpEff:'泵效率',approach:'最小换热温差',carnot:'制冷卡诺效率比',midP:'冷段级间压力',
 nickelPrice:'原料镍',solventPrice:'补加丙酮',heatPrice:'外供热',electricPrice:'电价',coolingPrice:'循环冷却水',credit:'排液镍回收抵扣',purgeFee:'排液处理费',hours:'年运行小时'
};
export const choices={
 acContacts:{1:'单级洗涤',2:'两级逆流'},waterContacts:{1:'一级',2:'两级错流',3:'三级错流'},
 columns:{1:'单塔',2:'双塔'},solventFit:{joint:'联合拟合',legacy:'早期拟合'},
 waterSLE:{specified:'指定浓度',T1:'α-六水 · T1',T5:'α-六水 · T5'},layout:{dual:'双段压缩',warm:'仅热段压缩'},
 pressureSpec:{fixed:'指定压力',lift:'随温升调整'},bulkSpec:{molal:'出口浓度',vapor:'汽化率'}
};
const units={
 'kg/h':'rate','mg/L':'Ni Co Mg Na Fe Al Mn Zn','mol/L':'acid','kg/L':'density',
 'kg/kg':'hold ratio acWash waterWash','mg/kg':'endpoint moisture solventResidue','ppm':'guard',
 '%':'capture pre acPurge blend acDisplace acLoss evapVF primary secondary secondaryPurity waterPurge waterLoss waterDisplace bulkVF isoEff mechEff motor pumpEff carnot',
 bar:'primaryP secondaryP preP evapP preOut recycleOut bulkOut finOut midP','°C':'preCond bulkT','kWh/t':'evapTrim',
 'mol/kg':'waterNi waterAcid bulkNi',K:'bulkLift approach','$/kg':'nickelPrice solventPrice credit','$/GJ':'heatPrice coolingPrice','$/kWh':'electricPrice','$/t':'purgeFee',h:'hours'
};
export const unit=Object.fromEntries(Object.entries(units).flatMap(([u,s])=>s.split(' ').map(k=>[k,u])));
export const scale=k=>unit[k]==='%'?100:['guard','moisture','solventResidue'].includes(k)?1e6:1;
export const inputNumber=(v,k)=>Number((v*scale(k)).toPrecision(12));
export const display=(v,k)=>choices[k]?.[v]??inputNumber(v,k);
export function fields(route){
 const ac=route==='ASC';
 return [
 ['工艺设定',ac?'rate endpoint pre primary primaryRR columns':'rate layout bulkT bulkLift pressureSpec bulkOut bulkSpec bulkNi bulkVF waterSLE waterAcid waterNi'],
 ['原液组成','Ni acid density Co Fe Mg Al Zn Mn Na'],
 ['过滤与洗涤',ac?'capture hold acContacts acDisplace acLoss acWash moisture solventResidue guard':'capture hold waterContacts waterDisplace waterLoss waterWash moisture'],
 ...(ac?[['溶剂与循环','solventFit ratio blend acPurge evapVF secondary secondaryPurity'],
 ['操作条件','primaryP secondaryP preP preOut preCond evapP recycleOut evapTrim']]:[['循环与压缩','waterPurge midP finOut']]),
 ['设备与换热','approach isoEff mechEff motor pumpEff carnot'],
 ['价格与运行','nickelPrice solventPrice heatPrice electricPrice coolingPrice credit purgeFee hours']
 ].map(([label,keys])=>({label,keys:keys.split(' ')}));
}
export const enabled=(p,k)=>({
 secondary:p.columns===2,secondaryPurity:p.columns===2,secondaryP:p.columns===2,
 bulkNi:p.bulkSpec==='molal',bulkVF:p.bulkSpec==='vapor',waterNi:p.waterSLE==='specified',
 bulkOut:p.pressureSpec==='fixed',midP:p.layout==='dual',finOut:p.layout==='dual'
}[k]??true);
export const metrics={
 crystals:['干晶体产量','kg/h',2],product:['含夹带物产品','kg/h',2],feed:['新鲜原液','kg/h',1],freshNi:['原料镍','kg/t',3],crystalRecovery:['晶体镍回收率','%',2],
 productNi:['产品总镍','kg/t',3],purge:['排放母液','t/t',3],purgeNi:['排液镍','kg/t',3],finesNi:['细晶损失镍','kg/t',3],
 losses:['合计镍损失','kg/t',3],makeup:['补加丙酮','kg/t',3],productAcid:['产品残酸','mg/kg',2],productWater:['游离水','mg/kg',2],productAcetone:['产品残丙酮','mg/kg',2],
 traceTotal:['七种杂质金属合计','mg/kg',3],wastewater:['出水丙酮','mg/kg',2],endpoint:['母液镍','mg/kg',2],motherNi:['母液硫酸镍','mol/kg',4],motherAcid:['母液硫酸','mol/kg',4],
 waterRemoved:['前段除水率','%',2],wash:['洗液用量','kg/t',2],evaporation:['蒸发水量','kg/h',1],
 externalHeat:['外供热','GJ/t',3],cooling:['循环水冷却','GJ/t',3],electricity:['总电耗','kWh/t',1],refrigeration:['制冷电耗','kWh/t',1],machines:['压缩机与泵电耗','kWh/t',1],recovered:['公用工程热回收','GJ/t',3],
 conversion:['转化成本','$/t',2],resource:['资源成本','$/t',2],net:['净成本','$/t',2],annual:['年净成本','$/年',0]
};
export const costLabels={nickel:'原料镍',solvent:'补加丙酮',heat:'外供热',power:'电力',cooling:'循环冷却',treatment:'排液处理',credit:'镍回收抵扣'};
export const phaseNames={alpha6:'α-六水',beta6:'β-六水',hepta:'七水',mono:'一水'};
export const unitNames={
 ASC:'结晶反应器',FILTER:'晶体过滤器',WASH:'洗涤分离',WASH2:'二级洗涤',DESOLV:'产品干燥',GUARD:'保护过滤器',
 'P-EV':'预蒸发器','E-BULK':'热段蒸发器','E-FIN':'冷段闪蒸器',EVAP:'循环蒸发器',RECOV:'丙酮主塔',WREC:'凝液回收塔',
 'P-CMP':'预蒸发压缩机','A-CMP':'循环压缩机','B-CMP':'热段压缩机','F-CMP1':'冷段一级压缩机','F-CMP2':'冷段二级压缩机',
 'M-AQ':'母液混合','S-AQ':'塔底分流','R-SPL':'滤液分流','M-SOL':'溶剂调配','S-SOL':'溶剂分流','W-SPL':'洗水分流',
 'W-DISS':'洗涤溶损',WDIS2:'二级溶损',COLLECT:'回流收集','A-LET':'减压闪蒸','FEED-HX':'进料预热','B-HX':'热段冷凝','F-HX':'冷段冷凝',
 'D-EVAP':'干燥汽化','D-COND':'干燥冷凝','L-COLL':'冷凝液汇流','W-COLL':'洗水汇流','P-MHX':'预蒸发换热','P-FHX':'进料预热','A-MHX':'循环换热','W-HX':'副塔预热'
};
const generic={Mixer:'混合器',FSplit:'分流器',Pump:'输送泵',Compr:'压缩机',HeatX:'换热器',Heater:'加热 / 冷却',Flash2:'闪蒸器',RStoic:'化学计量反应',Sep:'分离器',Column:'精馏塔',Valve:'节流'};
export const unitLabel=b=>unitNames[b.id]||generic[b.type];
export const hints={
 rate:'六水合硫酸镍晶体，不含夹带液',endpoint:'按含全部溶剂和溶质的母液计，使用指定终点',primary:'按进主塔的丙酮计',blend:'体积分数按 0.784 与 0.997 kg/L 换算',
 ratio:'进入结晶器的纯丙酮质量与 CRYFEED 自由水质量之比',hold:'每千克捕集晶体所持液体质量',pre:'新鲜进料中被预蒸发的水分数',acLoss:'两级时总溶损按相同分率分给每级',
 evapVF:'按表观总摩尔流量计',bulkVF:'按表观总摩尔流量计',secondaryPurity:'质量分数',bulkLift:'热段冷凝温度减蒸发温度',
 waterSLE:'可按 25 °C 下 α-六水合物的 SI = 0 反求镍浓度',approach:'热量级联的最小温差，另检查已指定的换热器端差',
 credit:'仅对排液镍计价，细晶不计抵扣',purgeFee:'按每吨排液计',density:'质量浓度换算为各硫酸盐进料所用的原液密度'
};
export function message(err){
 const s=String(err?.message||err);
 const field=s.split(' ∉ ')[0];
 if(Object.hasOwn(defaults,field)&&s.includes(' ∉ '))return titles[field]+' 允许范围为 '+domains[field].map(x=>inputNumber(x,field)).join(' – ')+' '+(unit[field]||'');
 const text=[
 ['A dissolved stream','产品中仍有溶解盐，不能将游离水和残留溶剂同时设为零。请保留可用溶剂或调高游离水。'],
 ['Compressor pressure ratio','压缩机出口压力需要高于入口，单级压比上限为 4。请检查各级排压。'],
 ['Heat duty exceeds','换热负荷超过两相区间。请检查温度、压力和汽化率。'],
 ['RECOV failed','主塔未满足相平衡与热量平衡。请检查回流比、回收率和丙酮比例。'],
 ['WREC failed','副塔未满足相平衡与热量平衡。请检查回收率和馏出液纯度。'],
 ['Bubble point did not','当前工况下泡点求解未收敛。请检查压力与组成。'],
 ['Warm compressor','热段压缩机排压不足。将热段排压改为“随温升调整”，或降低冷凝温升。'],
 ['Cold compressor','冷段排压不足以在 35 °C 冷凝。提高末级出口压力。'],
 ['Cold condensate','冷凝液仍含蒸气，需要调整终点或冷凝条件。'],
 ['Compressor discharge','所选排压不能在指定温度下冷凝。请提高排压或降低冷凝温度。'],
 ['Recovered solvent','回收溶剂携水超出配液目标。请提高主塔回流比或降低配液体积分数。'],
 ['Insufficient rinse','洗液不足以达到持液要求。请提高洗液用量或减小滤饼持液比。'],
 ['No feasible hydrate','按当前残镍无法形成晶体。请降低终点、提高进料镍浓度或加强预蒸发。'],
 ['Evaporation split','蒸发分配使一段蒸气流量为负。请降低热段浓度或汽化率。'],
 ['Drying targets','指定干燥残留超过滤饼持液，请减少水或丙酮残留。'],
 ['Infeasible recycle','指定闪蒸汽化率与可用溶剂量不相容。'],
 ['Impossible nickel','原液与母液组成无法同时满足镍和酸平衡。'],
 ['No free filtrate','滤饼带液超过可用母液，无法分出自由滤液。'],
 ['Insufficient utility','热量级联无法闭合。请检查换热温差及公用工程温度等级。'],
 ['No physical root','当前规格下找不到物理解，请调整温度、压力或分离规格。']
 ].find(([s0])=>s.startsWith(s0));
 return text?text[1]:s;
}
