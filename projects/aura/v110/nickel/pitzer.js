// Aqueous NiSO4–H2SO4. Molality per kg of free water. Sibarani et al.
// doi:10.1016/j.ces.2025.122282, Model 3 and T-1/T-5. Sippola 2015, Eq. 64.
// The mixed solvent liquor never enters these equations.
import {root, requireState, sum} from './math.js';
const R=8.31446261815324,T0=298.15;
const LOW=[-1.0991e-11,-2.563e-12,1.943e-12,4.6333e-11,-5.0847e-11,-8.21969e-10,1.229405e-9,1.352261e-8,-2.5267769e-8,-2.02099617e-7,3.96566462e-7,2.937706971e-6,-4.53789571e-6,-4.5036975204e-5,3.6583601823e-5,.000636874599598,.000388260636404,-.007299499690937,-.029779077456514,-.060076477753119,1.925154014814667];
const HIGH=[2.37816e-10,-2.849257e-9,-6.944757e-9,4.558555e-9,8.077957e-8,2.16991779e-7,-2.5045388e-7,-3.548684306e-6,-4.583768938e-6,3.4682122751e-5,8.7294451594e-5,-.000242107641309,-.000887171310131,.001130378079086,.006519840398744,-.001668087945272,-.036552745910311,-.028796057604906,.150044637187895,.462762985338493,.628023320520852];
function harvie(x) {
  const z=x<1?4*x**.2-2:40/9*x**(-.1)-22/9;
  let b0=0,b1=0,b2=0;
  for (const a of x<1?LOW:HIGH) { b2=b1; b1=b0; b0=z*b1-b2+a; }
  return x/4-1+(b0-b2)/2;
}
const ap=[.797256081240/2,.0573389669896,.000977632177788,.00489973732417,-.00313151784342,.00179145971002,-.000920584241844,.000443862726879,-.000203661129991,.0000900924147948,-.0000388189392385,.0000164245088592,-.00000686031972567,.00000283455806377,-.00000115641433004,.000000461489672579,-.000000177069754948,.0000000612464488231,-.0000000175689013085];
function slope(T) {
  const x=(2*T-607.3)/139;
  let a=1,b=x,y=ap[0]+ap[1]*x;
  for(let i=2;i<ap.length;i++){ [a,b]=[b,2*x*b-a]; y+=ap[i]*b; }
  return y+2.99e-8;
}
const hydrates={
  hepta:[7,-12698,-11786.6,[-630.650,25.469,-288.690,115.110],[-10.165,-.136,8.651,6.950]],
  alpha6:[6,-12407,-5491.8,[-630.130,25.459,-288.540,115.110],[-9.642,-.146,8.804,6.950]],
  beta6:[6,-11677,2294.5,[-629.350,25.436,-288.540,115.110],[-10.094,-.195,8.804,6.950]],
  mono:[1,2021,55541.8,[-626.090,25.363,-287.770,115.110],[-5.603,-.242,9.569,6.950]]
};
function logK(h,T) {
  let H=h[2], S=(H-h[1])/T0, a=T0;
  for(const [i,b] of [[3,Math.min(T,328)],[4,T]]){
    if (b<=a) continue;
    const c=h[i], A=c[0]*100, B=c[1]*10,C=c[2]/1000,D=c[3]*1e7;
    H+=A*(b-a)+B/2*(b*b-a*a)+C/3*(b**3-a**3)-D*(1/b-1/a);
    S+=A*Math.log(b/a)+B*(b-a)+C/2*(b*b-a*a)-D/2*(1/b**2-1/a**2);
    a=b;
  }
  return (H/T-S)/R;
}
function g(x){return x<.001?1-2*x/3+x*x/4-x**3/15+x**4/72:2*(-Math.expm1(-x)-x*Math.exp(-x))/(x*x);}
function activities(m,T,A,model){
  const [n,h,s,b]=m, I=2*(n+s)+.5*(h+b), Z=2*(n+s)+h+b;
  // Partial derivatives of G^ex/RT at fixed ionic strength plus its I derivative.
  const c0=(41.1528/T-.09889)/4,c1=model===1?.01413/Math.sqrt(8):0,c2=(.137684-30.395/T)/Math.sqrt(8);
  const c=n*s*c0+n*b*c1+h*s*c2,psi=model===5?598.862/T-3.73838+.0057*T:0;
  function coeff(i) {
    const z=Math.sqrt(i),J=6*A*z, e=(harvie(2*J)-.5*(harvie(J)+harvie(4*J)))/i;
    return [-4*A*i/1.2*Math.log1p(1.2*z),e,
      2*(.42504-78.7176/T+(6.98976-1210.68/T)*g(1.4*z)+(32161.923/T-153.4124)*g(12*z))+Z*c0,
      2*(model===1?.30039+(2418.29/T-2.13079)*g(2*z):.47577+(1871.142/T-3.24522)*g(2*z))+Z*c1,
      2*12.0425/T+Z*c2,2*(.24106+22.0454/T-.00035118*T+(.333982+39.296/T)*g(2*z))];
  }
  const F=([d,e,ns,nb,hs,hb])=>d+(n*h+s*b)*e+n*s*ns+n*b*nb+h*s*hs+h*b*hb+n*s*b*psi;
  const co=coeff(I), [,e,ns,nb,hs,hb]=co,di=I*1e-5, q=(F(coeff(I+di))-F(coeff(I-di)))/(2*di);
  const ln=[h*e+s*ns+b*nb+s*b*psi+2*(q+c), n*e+s*hs+b*hb+.5*q+c,
    b*e+n*ns+h*hs+n*b*psi+2*(q+c),s*e+n*nb+h*hb+n*s*psi+.5*q+c];
  return {ln,lnAw:-.01801528*(sum(m)+sum(m.map((v,i)=>v*ln[i]))-F(co)),I};
}
// The original 25 °C study used a fixed Aφ. Process-temperature screening
// uses the temperature-dependent CRP94 correlation, including at 25 °C.
export function brine(n,a,model=1,T=T0,fixed=T===T0){
  requireState(n>0&&a>=0&&T>=T0&&T<=373&&[1,5].includes(model)&&(!fixed||T===T0),'Aqueous Pitzer domain exceeded.');
  const A=fixed?.3915:slope(T), lk=-(57092.9-1724.98*T+275.667*T*Math.log(T))/(R*T);
  const ions=b=>[n,2*a-b,n+a-b,b], ceiling=Math.min(2*a,n+a);
  const balance=b=>{
    const m=ions(b), l=activities(m,T,A,model).ln;
    return Math.log(m[1]*m[2]/b)+l[1]+l[2]-l[3]-lk;
  };
  const b=a===0?0:root(balance,ceiling*1e-14,ceiling*(1-1e-14),ceiling*2e-13);
  const m=ions(b),{ln,lnAw,I}=activities(m,T,A,model);
  const si=Object.fromEntries(Object.entries(hydrates).map(([k,h])=>[k,(Math.log(n*m[2])+ln[0]+ln[2]+h[0]*lnAw-logK(h,T))/Math.LN10]));
  const phase=Object.keys(si).reduce((x,y)=>si[x]>si[y]?x:y);
  return {model,T,n,a,bisulfate:b,ions:m,charge:2*n+m[1]-2*m[2]-b,lnGamma:ln,aw:Math.exp(lnAw),ionicStrength:I,si,phase,maxSI:si[phase]};
}
export function saturatedNi(acid,model=1){
  requireState(acid>=1.101&&acid<=6.224,'α-6H₂O saturation range is 1.101–6.224 mol/kg acid.');
  return root(n=>brine(n,acid,model).si.alpha6,.04,3.5,1e-9);
}
