import {closure} from './chemistry.js';
import {requireState} from './math.js';
// Block ID, operation, inlets and outlets. Split the two equipment trains
// from the shared filter/wash/dryer so each variant has one connected graph.
const common=`
DESOLV Sep WASHED PRODUCT,OFFLIQ
W-DISS RStoic WETCAKE,WASHIN W-SLURRY
WASH Sep W-SLURRY WASHED,WASHLIQ`;
const solvent=`
P-FHX HeatX PCON,FEED P-CHOT,P-FEED
P-MHX HeatX P-SUP,P-FEED P-HOT,P-2PH
P-EV Flash2 P-2PH PVAP,PCON
P-CMP Compr PVAP P-SUP
P-COND Heater P-HOT PCOND
PW-P Pump PCOND PWOUT
P-CW Heater P-CHOT PCW
P-CH Heater PCW PCH
P-P Pump PCH PFEED
M-AQ Mixer AQCOLD,PFEED CRYFEED
ASC RStoic SOLVENT,CRYFEED SLURRY
FILTER Sep SLURRY WETCAKE,FILTRATE
D-EVAP Heater OFFLIQ D-VAP
D-COND Heater D-VAP D-LIQ
D-P Pump D-LIQ D-RET
COLLECT Mixer FILTRATE,WASHLIQ,D-RET RECFEED
GUARD Sep RECFEED COLFEED,FINES
P-FEED Pump COLFEED PUMPED
RECOV Column PUMPED ACDIST,BOTTOMS
P-REC Pump ACDIST REC-P
S-AQ FSplit BOTTOMS AQREC,PURGE
A-LET Valve AQREC A-LOW
A-MHX HeatX A-SUP,A-LOW A-HOT,A-2PH
EVAP Flash2 A-2PH EVVAP,AQCON
A-CMP Compr EVVAP A-SUP
AQ-CW Heater AQCON AQWARM
AQ-CH Heater AQWARM AQCHILL
AQ-P Pump AQCHILL AQCOLD
COND-W Heater A-HOT CONDENS
CW-P Pump CONDENS WATOUT
W-HX HeatX W-BOT,WATOUT W-COOL,W-PRE
WREC Column W-PRE SACD,W-BOT
SAC-P Pump SACD SACRET
WW-CW Heater W-COOL WWCOLD
WW-P Pump WWCOLD WWOUT
M-SOL Mixer REC-P,MAKEUP,SACRET BLEND
CW-REC Heater BLEND WARMAC
CH-REC Heater WARMAC COOLAC
S-SOL FSplit COOLAC SOLVENT,WASHIN`;
const evaporative=`
FEED-HX HeatX B-HOT,FEED B-COOL,E-PRE
E-BULK Flash2 E-PRE BULKVAP,BULKLIQ
B-CMP Compr BULKVAP B-SUP
B-HX Heater B-SUP B-HOT
B-COND Heater B-COOL BCOND
E-COOL Heater BULKLIQ BCOOL
B-P Pump BCOOL BFLOW
M-AQ Mixer RETURN,BFLOW CRYFEED
ASC RStoic CRYFEED CRYRAW
E-FIN Flash2 CRYRAW FINVAP,SLOW
E-P Pump SLOW SLURRY
F-CMP1 Compr FINVAP F-MID
F-CMP2 Compr F-MID F-SUP
F-HX Heater F-SUP F-HOT
F-COND Heater F-HOT FCOND
FILTER Sep SLURRY WETCAKE,RAWFILT
GUARD Sep RAWFILT FILTRATE,FINES
R-SPL FSplit FILTRATE R-LOW,PURGE
COLLECT Mixer WASHLIQ,R-LOW RECFEED
R-P Pump RECFEED RETURN
D-EVAP Heater OFFLIQ DRYVAP
D-COND Heater DRYVAP DCOND
D-LIFT Pump DCOND D-LIFTED
L-COLL Mixer FCOND,D-LIFTED L-COND
L-P Pump L-COND L-RET
W-COLL Mixer BCOND,L-RET WCLEAN
W-SPL FSplit WCLEAN W-LOW,WATOUT
W-P Pump W-LOW WASHIN`;
export function network(route,p) {
  const ac=route==='ASC', rows=(ac?solvent:evaporative)+common;
  const graph=Object.fromEntries(rows.trim().split('\n').map(line=>{
    const [id,type,s,t]=line.split(' ');
    return [id,{id,type,inputs:s.split(','),outputs:t.split(',')}];
  }));
  if(ac&&p.acContacts===2){
    graph['W-DISS'].inputs[1]='WRTN'; graph.WASH.outputs[0]='W-CAKE1';
    graph.WDIS2={id:'WDIS2',type:'RStoic',inputs:['W-CAKE1','WASHIN'],outputs:['W-SL2']};
    graph.WASH2={id:'WASH2',type:'Sep',inputs:['W-SL2'],outputs:['WASHED','WRTN']};
  }
  if(ac&&p.columns===1){
    for(const k of ['W-HX','WREC','SAC-P']) delete graph[k];
    graph['M-SOL'].inputs.pop(); graph['WW-CW'].inputs=['WATOUT'];
  }
  if(!ac&&p.layout==='warm'){
    for(const k of ['F-CMP1','F-CMP2','F-HX','E-COOL']) delete graph[k];
    graph['F-COND'].inputs=['FINVAP'];graph['B-P'].inputs=['BULKLIQ'];
  }
  return graph;
}
export function auditNetwork(route,p,s){
  const graph=network(route,p),ins=new Set(),outs=new Set();
  for(const block of Object.values(graph)){
    const {inputs,outputs,id,type}=block;
    for(const [keys,seen] of [[inputs,ins],[outputs,outs]]) for(const k of keys){
      requireState(!seen.has(k)&&s[k],'Missing or duplicate stream '+k);
      seen.add(k);
    }
    const a=closure(inputs.map(n=>s[n]),outputs.map(n=>s[n]),type==='RStoic');
    requireState(a.pass,'Material balance failed in '+id+': '+JSON.stringify(a));
    block.balance=a;
  }
  const sources=[...ins].filter(k=>!outs.has(k)),sinks=[...outs].filter(k=>!ins.has(k));
  const balance=closure(sources.map(k=>s[k]),sinks.map(k=>s[k]));
  requireState(balance.pass && sources.length===(route==='ASC'?2:1) && sinks.length===(route==='ASC'?5:4),'Plant boundary failed.');
  return {graph,balance,sources,sinks};
}
