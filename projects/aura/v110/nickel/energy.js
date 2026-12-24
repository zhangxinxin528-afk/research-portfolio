// All stream states: T in °C, P absolute bar, H kW, vf mol/mol apparent.
// Use explicit enthalpy matching for internal exchangers and adiabatic mixers.
import {total,mol,MW} from './chemistry.js';
import {compress,inventory,dilute,aqueousPressure,bubble,waterPs} from './fluid.js';
import {hLiquid,hVapor,liquidTemperature,partial,pump,acMoleFraction,volatileMoles} from './enthalpy.js';
import {requireState,sum} from './math.js';
import {waterSaturationPressure} from '../shared/aqueous/water-if97.js';
import {columnFeedP} from './inputs.js';
export function energy(route,p,m) {
  const {s,graph,columns}=m, ac=route==='ASC',dual=p.layout==='dual',states={},rotating={},hx={},warnings=[];
  const insH=ids=>sum(ids.map(n=>states[n].H));
  const l=(id,T,P=1.01325)=>states[id]={T,P,H:hLiquid(s[id],T,P,p),vf:0};
  const v=(id,T,P)=>states[id]={T,P,H:hVapor(s[id],T,P),vf:1};
  const match=(id,H,P,guess)=>l(id,liquidTemperature(s[id],H,P,p,guess),P);
  const mix=(id,P,guess)=>match(graph[id].outputs[0],insH(graph[id].inputs),P,guess);
  function lift(id,P) {
    const source=graph[id].inputs[0], dest=graph[id].outputs[0],a=states[source];
    const z=rotating[id]=pump(s[source],a.T,a.P,P,p);
    return match(dest,a.H+z.gasKW,P,a.T);
  }
  function compressor(id,P) {
    const source=graph[id].inputs[0], dest=graph[id].outputs[0],a=states[source],st=s[source];
    const z=rotating[id]=compress(a.T+273.15,a.P,P,acMoleFraction(st),volatileMoles(st),p);
    return v(dest,z.T-273.15,P);
  }
  function exchanger(id) {
    const b=graph[id],[hi,ci]=b.inputs.map(n=>states[n]),[ho,co]=b.outputs.map(n=>states[n]);
    const duty=hi.H-ho.H,approach=Math.min(hi.T-co.T,ho.T-ci.T);
    requireState(duty>=0 && approach>0,id+' has temperature crossover.');
    if (approach<p.approach-1e-5) warnings.push({code:'approach',id,value:approach});
    hx[id]={duty,approach};
  }
  l('FEED',25);
  for(const n of ['W-SLURRY','WASHED','WASHLIQ','PRODUCT','OFFLIQ'])l(n,25);
  if(ac){
    l('MAKEUP',25,1.3);
    const pre=s.PCON, inv=dilute(inventory(pre),volatileMoles(pre));
    const temp=bubble(p.preP,0,inv,p.solventFit).T-273.15;
    l('PCON',temp,p.preP); v('PVAP',temp,p.preP);
    l('P-CHOT',37,p.preP);
    match('P-FEED',states.FEED.H+states.PCON.H-states['P-CHOT'].H,p.preP,36);
    exchanger('P-FHX');
    compressor('P-CMP',p.preOut);
    requireState(waterPs(p.preCond+273.15)<p.preOut-.02,'Compressor discharge cannot condense at the chosen temperature.');
    l('P-HOT',p.preCond,p.preOut-.02);
    const h=states['P-FEED'].H+states['P-SUP'].H-states['P-HOT'].H;
    states['P-2PH']=partial(s.FEED,p.preP,h,p,Math.min(mol(s.PVAP)*1.1,volatileMoles(s.FEED)*.98));
    exchanger('P-MHX');
    l('PCW',35,p.preP-.02);l('PCH',25,p.preP-.04);lift('P-P',1.01325);
    l('PCOND',35,.48);lift('PW-P',1.2);
    const main=columns.RECOV;
    l('ACDIST',main.top,p.primaryP);l('BOTTOMS',main.bottom,p.primaryP+.095);
    lift('P-REC',1.3);
    l('PURGE',main.bottom,p.primaryP+.095);l('AQREC',main.bottom,p.primaryP+.095);
    states['A-LOW']=partial(s.AQREC,p.evapP,states.AQREC.H,p,mol(s.EVVAP));
    const tt=m.flash.T-273.15;
    v('EVVAP',tt,p.evapP);l('AQCON',tt,p.evapP);
    compressor('A-CMP',p.recycleOut);
    const h2=states.EVVAP.H+states.AQCON.H-p.evapTrim*p.rate/1000;
    states['A-2PH']=partial(s.AQREC,p.evapP,h2,p,mol(s.EVVAP)*1.00001);
    const ah=states['A-SUP'].H+states['A-LOW'].H-h2;
    states['A-HOT']=partial(s.EVVAP,p.recycleOut-.02,ah,p,volatileMoles(s.EVVAP)*.985);
    exchanger('A-MHX');
    l('AQWARM',35,p.evapP-.02);l('AQCHILL',25,p.evapP-.04);lift('AQ-P',1.2);
    mix('M-AQ',1.01325,25);
    l('CONDENS',35,.48);lift('CW-P',1.2);
    if(p.columns===2){
      l('W-PRE',75,1.15);
      l('SACD',columns.WREC.top,p.secondaryP);l('W-BOT',columns.WREC.bottom,p.secondaryP+.02);
      match('W-COOL',states['W-BOT'].H+states.WATOUT.H-states['W-PRE'].H,p.secondaryP,46);
      exchanger('W-HX');lift('SAC-P',1.3);
    }
    l('WWCOLD',35,p.columns===2?p.secondaryP-.02:.58);lift('WW-P',1.2);
    mix('M-SOL',1.3,56);
    l('WARMAC',35,1.25);
    for(const n of ['COOLAC','SOLVENT','WASHIN'])l(n,25,1.2);
    l('SLURRY',25);
    l('FILTRATE',25);l('WETCAKE',25);
    if(p.acContacts===2)for(const k of ['WRTN','W-SL2','W-CAKE1'])l(k,25);
    v('D-VAP',40,.15);l('D-LIQ',5,.14);lift('D-P',1.01325);
    const collect=mix('COLLECT',1.01325,25);
    for(const n of ['FINES','COLFEED']) l(n,collect.T);
    lift('P-FEED',columnFeedP(p));
  }else{
    l('E-PRE',65,.95);
    const bp=aqueousPressure(p.bulkT+273.15,dilute(inventory(s.BULKLIQ),volatileMoles(s.BULKLIQ)));
    const fp=aqueousPressure(298.15,dilute(inventory(m.mother),volatileMoles(m.mother)));
    const tc=p.bulkT+p.bulkLift,pc=waterPs(tc+273.15);
    // Same pressure policy as the 10 K matched-lift operating study.
    // Preserve the difference to IF97 saturation pressure at 85 °C.
    const pout=p.pressureSpec==='fixed'?p.bulkOut:.6+(waterSaturationPressure(tc+273.15)-waterSaturationPressure(358.15))/1e5;
    requireState(pout>=pc-1e-7,'Warm compressor pressure is too low for the requested lift.');
    l('BULKLIQ',p.bulkT,bp);v('BULKVAP',p.bulkT,bp);compressor('B-CMP',pout);
    l('B-HOT',tc,pc);
    // The total pressure drop from B-CMP to the FEED-HX hot outlet is
    // 0.04 bar in both the constant-pressure and variable-lift decks.
    // For a user-specified larger drop at the condenser, avoid pressure gain.
    match('B-COOL',states['B-HOT'].H+states.FEED.H-states['E-PRE'].H,Math.min(pout-.04,pc),38);
    exchanger('FEED-HX');
    l('BCOND',35,.25);
    if(dual) l('BCOOL',25,.25);
    lift('B-P',1.01325);
    l('CRYRAW',25); v('FINVAP',25,fp);l('SLOW',25,fp);
    const slurry=lift('E-P',1.01325);
    for(const k of ['WETCAKE','RAWFILT','FILTRATE','FINES','PURGE','R-LOW'])l(k,slurry.T);
    const cold=dual?waterPs(308.15):Math.min(.0195,fp*.99);
    requireState(cold>waterPs((dual?34:16)+273.15),'Cold condensate would remain partly vapor.');
    if(dual){
      requireState(p.finOut>=cold,'Cold compressor pressure is too low to condense at 35 °C.');
      compressor('F-CMP1',p.midP);compressor('F-CMP2',p.finOut);
      l('F-HOT',35,cold);
    }
    l('FCOND',dual?34:16,cold);
    v('DRYVAP',40,.05);l('DCOND',5,.0095);lift('D-LIFT',cold);
    mix('L-COLL',cold,dual?33:15);
    lift('L-P',.25);const wc=mix('W-COLL',.25,34);
    l('W-LOW',wc.T,.25);l('WATOUT',wc.T,.25);
    lift('W-P',1.01325);
    mix('COLLECT',1.01325,25);lift('R-P',1.2);
    mix('M-AQ',1.01325,dual?25:50);
  }
  const duties={},tol=3e-6*Math.max(1,p.rate/1000);
  let largest=0;
  for(const block of Object.values(graph)){
    const {id,inputs,outputs,type}=block;
    const net=insH(outputs)-insH(inputs);
    let duty=0;
    if(type==='Column'){
      duty=columns[id].condenser+columns[id].reboiler;
      duties[id+'/reboiler']=columns[id].reboiler;duties[id+'/condenser']=columns[id].condenser;
    }else if(['Heater','RStoic','Flash2','Sep'].includes(type)){
      duty=net;duties[id]=net;
    }
    const work=rotating[id]?.gasKW??0,residual=net-work-duty;
    block.energy={duty,work,residual,electric:rotating[id]?.electricKW??0,internal:hx[id]?.duty??0};
    largest=Math.max(largest,Math.abs(residual));
    requireState(Math.abs(residual)<tol,id+' energy residual '+residual+' kW.');
  }
  const netH=insH(m.sinks)-insH(m.sources), external=sum(Object.values(duties)),work=sum(Object.values(rotating).map(k=>k.gasKW));
  const residual=netH-external-work;
  requireState(Math.abs(residual)<1e-5*Math.max(1,p.rate/1000),'Plant energy residual '+residual+' kW.');
  return {states,rotating,duties,hx,warnings,closure:{netH,external,work,residual,largest}};
}
