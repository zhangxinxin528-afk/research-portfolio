// Independent implementation of IAPWS R7-97(2012), equations 7, 15–17, 30 and 31.
// Numerical coefficients: official tables 2, 10, 11 and 34. Attribution: IAPWS.
export const waterIf97Source = { label: 'IAPWS-IF97 · R7-97(2012)',
  url: 'https://iapws.org/technical-guidance/release/IF97-Rev.download', tables: [2, 10, 11, 34] };
const gasConstant = 461.526;
const liquid = [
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
const ideal = [[0,-9.6927686500217],[1,10.086655968018],[-5,-.0056087911283020],[-4,.071452738081455],
  [-3,-.40710498223928],[-2,1.4240819171444],[-1,-4.3839511319450],[2,-.28408632460772],[3,.021268463753307]];
const residual = [
  [1,0,-.0017731742473213],[1,1,-.017834862292358],[1,2,-.045996013696365],[1,3,-.057581259083432],[1,6,-.050325278727930],
  [2,1,-.000033032641670203],[2,2,-.00018948987516315],[2,4,-.0039392777243355],[2,7,-.043797295650573],[2,36,-.000026674547914087],
  [3,0,2.0481737692309e-8],[3,1,4.3870667284435e-7],[3,3,-.000032277677238570],[3,6,-.0015033924542148],[3,35,-.040668253562649],
  [4,1,-7.8847309559367e-10],[4,2,1.2790717852285e-8],[4,3,4.8225372718507e-7],[5,7,2.2922076337661e-6],
  [6,3,-1.6714766451061e-11],[6,16,-.0021171472321355],[6,35,-23.895741934104],[7,0,-5.9059564324270e-18],
  [7,11,-1.2621808899101e-6],[7,25,-.038946842435739],[8,8,1.1256211360459e-11],[8,36,-8.2311340897998],
  [9,13,1.9809712802088e-8],[10,4,1.0406965210174e-19],[10,10,-1.0234747095929e-13],[10,14,-1.0018179379511e-9],
  [16,29,-8.0882908646985e-11],[16,50,.10693031879409],[18,57,-.33662250574171],[20,20,8.9185845355421e-25],
  [20,35,3.0629316876232e-13],[20,48,-4.2002467698208e-6],[21,21,-5.9056029685639e-26],[22,53,3.7826947613457e-6],
  [23,39,-1.2768608934681e-15],[24,26,7.3087610595061e-29],[24,40,5.5414715350778e-17],[24,58,-9.4369707241210e-7]
];
const saturation = [0,1167.0521452767,-724213.16703206,-17.073846940092,12020.824702470,-3232555.0322333,
  14.915108613530,-4823.2657361591,405113.40542057,-.23855557567849,650.17534844798];

export function waterSaturationPressure(temperatureK) {
  if (!(temperatureK >= 273.15 && temperatureK <= 647.096)) throw new Error('Water saturation temperature must lie in 273.15–647.096 K.');
  const n = saturation, theta = temperatureK + n[9] / (temperatureK - n[10]);
  const a = theta ** 2 + n[1] * theta + n[2], b = n[3] * theta ** 2 + n[4] * theta + n[5], c = n[6] * theta ** 2 + n[7] * theta + n[8];
  return (2 * c / (-b + Math.sqrt(b ** 2 - 4 * a * c))) ** 4 * 1e6;
}

export function waterSaturationTemperature(pressurePa) {
  if (!(pressurePa >= waterSaturationPressure(273.15) && pressurePa <= 22.064e6)) throw new Error('Water saturation pressure is outside the IF97 saturation domain.');
  const n = saturation, beta = (pressurePa / 1e6) ** .25;
  const e = beta ** 2 + n[3] * beta + n[6], f = n[1] * beta ** 2 + n[4] * beta + n[7], g = n[2] * beta ** 2 + n[5] * beta + n[8];
  const d = 2 * g / (-f - Math.sqrt(f ** 2 - 4 * e * g));
  return (n[10] + d - Math.sqrt((n[10] + d) ** 2 - 4 * (n[9] + n[10] * d))) / 2;
}

export function waterIf97(temperatureK, pressurePa, phase) {
  if (!(temperatureK >= 273.15 && temperatureK <= 1073.15 && pressurePa > 0 && pressurePa <= 100e6)) throw new Error('Water state lies outside the supported IF97 region 1/2 domain.');
  let tau, pi, dt = 0, dtt = 0, dp = 0;
  if (phase === 'liquid') {
    if (!(temperatureK <= 623.15 && pressurePa >= waterSaturationPressure(temperatureK) * (1 - 1e-12))) throw new Error('Water liquid state is outside stable IF97 region 1.');
    tau = 1386 / temperatureK; pi = pressurePa / 16.53e6;
    for (const [i, j, n] of liquid) {
      if (j) dt += n * (7.1 - pi) ** i * j * (tau - 1.222) ** (j - 1);
      if (j && j !== 1) dtt += n * (7.1 - pi) ** i * j * (j - 1) * (tau - 1.222) ** (j - 2);
      if (i) dp -= n * i * (7.1 - pi) ** (i - 1) * (tau - 1.222) ** j;
    }
  } else if (phase === 'vapor') {
    const maxP = temperatureK <= 623.15 ? waterSaturationPressure(temperatureK) :
      temperatureK < 863.15 ? (.34805185628969e3 - 1.1671859879975 * temperatureK + .0010192970039326 * temperatureK ** 2) * 1e6 : 100e6;
    if (pressurePa > maxP * (1 + 1e-12)) throw new Error('Water vapor state is outside stable IF97 region 2.');
    tau = 540 / temperatureK; pi = pressurePa / 1e6; dp = 1 / pi;
    for (const [j, n] of ideal) {
      if (j) dt += n * j * tau ** (j - 1);
      if (j && j !== 1) dtt += n * j * (j - 1) * tau ** (j - 2);
    }
    for (const [i, j, n] of residual) {
      if (j) dt += n * pi ** i * j * (tau - .5) ** (j - 1);
      if (j && j !== 1) dtt += n * pi ** i * j * (j - 1) * (tau - .5) ** (j - 2);
      dp += n * i * pi ** (i - 1) * (tau - .5) ** j;
    }
  } else throw new Error('Select liquid or vapor water.');
  const enthalpyJPerKg = gasConstant * temperatureK * tau * dt, heatCapacityJPerKgK = -gasConstant * tau ** 2 * dtt;
  const volumeM3PerKg = gasConstant * temperatureK / pressurePa * pi * dp;
  return { phase, temperatureK, pressurePa, enthalpyJPerKg, heatCapacityJPerKgK, densityKgPerM3: 1 / volumeM3PerKg,
    reference: 'IF97: saturated liquid triple-point internal energy and entropy zero', source: waterIf97Source };
}
