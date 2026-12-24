import { d2, add, mul, pow, div, exp, sum } from './thermal-derivatives.js';

// Numerical facts from IAPWS R7-97(2012), Table 2. Region 1 Gibbs equation.
// Kept separate from the frozen v4 water implementation to expose analytic T derivatives.
const region1 = [
 [0,-2,.14632971213167],[0,-1,-.84548187169114],[0,0,-3.7563603672040],[0,1,3.3855169168385],
 [0,2,-.95791963387872],[0,3,.15772038513228],[0,4,-.016616417199501],[0,5,.00081214629983568],
 [1,-9,.00028319080123804],[1,-7,-.00060706301565874],[1,-1,-.018990068218419],[1,0,-.032529748770505],
 [1,1,-.021841717175414],[1,3,-.000052838357969930],[2,-3,-.00047184321073267],[2,0,-.00030001780793026],
 [2,1,.000047661393906987],[2,3,-.0000044141845330846],[2,17,-7.2694996297594e-16],[3,-4,-.000031679644845054],
 [3,0,-.0000028270797985312],[3,6,-8.5205128120103e-10],[4,-5,-.0000022425281908000],[4,-2,-6.5171222895601e-7],
 [4,10,-1.4341729937924e-13],[5,-8,-4.0516996860117e-7],[8,-11,-1.2734301741641e-9],[8,-6,-1.7424871230634e-10],
 [21,-29,-6.8762131295531e-19],[23,-31,1.4478307828521e-20],[29,-38,2.6335781662795e-23],[30,-39,-1.1947622640071e-23],
 [31,-40,1.8228094581404e-24],[32,-41,-9.3537087292458e-26]
];
export function liquidWaterDerivatives(temperatureK, pressurePa) {
  const t = d2(temperatureK,1), tau = add(div(1386,t),-1.222), x = 7.1-pressurePa/16.53e6;
  const gamma = sum(region1.map(([i,j,n]) => mul(n*x**i,pow(tau,j))));
  const gammaPi = sum(region1.filter(([i])=>i).map(([i,j,n])=>mul(-n*i*x**(i-1),pow(tau,j))));
  const gibbs = mul(461.526,mul(t,gamma)), volume = mul(461.526/16.53e6,mul(t,gammaPi));
  return { gibbs, density: pow(volume,-1), enthalpyJPerKg: gibbs[0]-temperatureK*gibbs[1], heatCapacityJPerKgK: -temperatureK*gibbs[2] };
}

// IF97 region 2, Tables 10 and 11; same Gibbs reference as liquid region 1.
const vaporIdeal=[[0,-9.6927686500217],[1,10.086655968018],[-5,-.0056087911283020],[-4,.071452738081455],
 [-3,-.40710498223928],[-2,1.4240819171444],[-1,-4.3839511319450],[2,-.28408632460772],[3,.021268463753307]];
const vaporResidual=[
 [1,0,-.0017731742473213],[1,1,-.017834862292358],[1,2,-.045996013696365],[1,3,-.057581259083432],[1,6,-.050325278727930],
 [2,1,-.000033032641670203],[2,2,-.00018948987516315],[2,4,-.0039392777243355],[2,7,-.043797295650573],[2,36,-.000026674547914087],
 [3,0,2.0481737692309e-8],[3,1,4.3870667284435e-7],[3,3,-.000032277677238570],[3,6,-.0015033924542148],[3,35,-.040668253562649],
 [4,1,-7.8847309559367e-10],[4,2,1.2790717852285e-8],[4,3,4.8225372718507e-7],[5,7,2.2922075337661e-6],
 [6,3,-1.6714766451061e-11],[6,16,-.0021171472321355],[6,35,-23.895741934104],[7,0,-5.9059564324270e-18],
 [7,11,-1.2621808899101e-6],[7,25,-.038946842435739],[8,8,1.1256211360459e-11],[8,36,-8.2311340897998],
 [9,13,1.9809712802088e-8],[10,4,1.0406965210174e-19],[10,10,-1.0234747095929e-13],[10,14,-1.0018179379511e-9],
 [16,29,-8.0882908646985e-11],[16,50,.10693031879409],[18,57,-.33662250574171],[20,20,8.9185845355421e-25],
 [20,35,3.0629316876232e-13],[20,48,-4.2002467698208e-6],[21,21,-5.9056029685639e-26],[22,53,3.7826947613457e-6],
 [23,39,-1.2768608934681e-15],[24,26,7.3087610595061e-29],[24,40,5.5414715350778e-17],[24,58,-9.4369707241210e-7]
];
export function vaporWaterDerivatives(temperatureK,pressurePa) {
  const t=d2(temperatureK,1), tau=div(540,t), pi=pressurePa/1e6;
  const gamma=sum([Math.log(pi),...vaporIdeal.map(([j,n])=>mul(n,pow(tau,j))),
    ...vaporResidual.map(([i,j,n])=>mul(n*pi**i,pow(add(tau,-.5),j)))]);
  const gibbs=mul(461.526,mul(t,gamma));
  return {gibbs,enthalpyJPerKg:gibbs[0]-temperatureK*gibbs[1],heatCapacityJPerKgK:-temperatureK*gibbs[2]};
}

export const dielectricSource = { label: 'Archer & Wang 1990 dielectric; IF97 water density',
  url: 'https://srd.nist.gov/jpcrdreprint/1.555853.pdf', equations: [1,3], table: 2,
  substitution: 'IF97 region 1 replaces the original Hill water equation of state.' };

export function waterDielectric(temperatureK, pressurePa) {
  const t = d2(temperatureK,1), p = pressurePa/1e6, shifted = add(t,-215);
  const rho = liquidWaterDerivatives(temperatureK,pressurePa).density;
  const fitted = sum([div(-.04044525*p,t),mul(103.618,pow(t,-.5)),div(75.32165,shifted),
    mul(-23.23778,pow(shifted,-.5)),mul(-3.548184,pow(shifted,-.25)),
    exp(add(div(-1246.311-.6928953*p,t),div(263307.7-204.4473*p,pow(t,2))))]);
  const g = add(1,mul(rho,mul(.001,fitted))), na = 6.0221367e23, k = 1.380658e-23, epsilon0 = 8.8541878e-12;
  const q = mul(na/(3*.0180153),mul(rho,add(18.1458392e-30,div(mul(g,6.1375776e-30**2),mul(3*epsilon0*k,t)))));
  const u = add(1,mul(9,q)), epsilon = mul(.25,add(u,pow(add(pow(u,2),8),.5)));
  const aPhi = div(mul(1.6021773e-19**3/3,pow(mul(2*Math.PI*na,rho),.5)),pow(mul(4*Math.PI*epsilon0*k,mul(epsilon,t)),1.5));
  return { relativePermittivity: epsilon, aPhi, source: dielectricSource };
}
