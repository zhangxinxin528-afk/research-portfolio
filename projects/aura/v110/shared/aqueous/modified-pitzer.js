import { d2, add, mul, div, pow, exp, sum } from './thermal-derivatives.js';

// Archer 1992 Eq. 36, with the published corrections to terms 6 and 7.
// Pressure is MPa; coefficients are source records, not part of the solver.
export function archerParameter(coefficients, temperatureK, pressurePa) {
  const t = d2(temperatureK,1), p = pressurePa/1e6, u = add(650,mul(-1,t)), v = add(t,-225), w = add(t,-200);
  const basis = [1,mul(.001,t),mul(4e-6,pow(t,2)),pow(w,-1),pow(t,-1),mul(100,pow(w,-2)),
    mul(200,pow(t,-2)),mul(8e-9,pow(t,3)),pow(u,-.5),1e-5*p,div(2e-4*p,v),div(100*p,pow(u,3)),
    mul(2e-8*p,t),div(2e-4*p,u),1e-7*p**2,div(2e-6*p**2,v),div(p**2,pow(u,3)),
    mul(2e-10*p**2,t),mul(4e-13*p**2,pow(t,2)),div(.04*p,pow(v,2)),mul(4e-11*p,pow(t,2)),
    div(2e-8*p**3,v),div(.01*p**3,pow(u,3)),div(200,pow(u,3))];
  return sum(Object.entries(coefficients).map(([index,value])=>mul(value,basis[Number(index)-1])));
}

// The small-x integral is evaluated directly, avoiding cancellation of 1-exp(-x)*polynomial.
function exponentialIntegral(x, order) {
  if (x > 1) return order === 1 ? (1-(1+x)*Math.exp(-x))/x**2 :
    (6-(6+6*x+3*x*x+x**3)*Math.exp(-x))/x**4;
  let term = 1, total = 1/(order+1);
  for (let k = 1; k <= 24; k++) { term *= -x/k; total += term/(order+k+1); }
  return total;
}

// Binary, completely dissociated, 1:1 electrolyte. Other charges need their own source model.
export function binaryModifiedPitzer(model, temperatureK, pressurePa, molality) {
  const [b0,b1,c0,c1] = model.parameters.map(data=>archerParameter(data,temperatureK,pressurePa));
  const aPhi = model.aPhi(temperatureK,pressurePa), b = model.b, r = Math.sqrt(molality);
  const x = model.alpha1*r, y = model.alpha2*r;
  const B = add(b0,mul(2*exponentialIntegral(x,1),b1));
  const C = add(c0,mul(4*exponentialIntegral(y,3),c1));
  const gex = molality === 0 ? d2(0) : sum([mul(-4*molality*Math.log1p(b*r)/b,aPhi),
    mul(2*molality**2,B),mul(2*molality**3,C)]);
  const phi = 1-aPhi[0]*r/(1+b*r)+molality*(b0[0]+b1[0]*Math.exp(-x))+
    2*molality**2*(c0[0]+c1[0]*Math.exp(-y));
  const logGammaDerivatives=sum([mul(-(r/(1+b*r)+2/b*Math.log1p(b*r)),aPhi),
    mul(molality,add(mul(2,b0),mul(2*exponentialIntegral(x,1)+Math.exp(-x),b1))),
    mul(molality**2,add(mul(3,c0),mul(4*exponentialIntegral(y,3)+2*Math.exp(-y),c1)))]);
  const logGamma=logGammaDerivatives[0];
  const R = model.gasConstant;
  return { temperatureK, pressurePa, molalityMolPerKgWater: molality,
    parameters: { beta0:b0[0],beta1:b1[0],c0:c0[0],c1:c1[0],aPhi:aPhi[0] },
    osmoticCoefficient: phi, logMeanActivityCoefficient: logGamma, meanActivityCoefficient: Math.exp(logGamma),
    waterActivity: Math.exp(-2*model.waterMolarMassKg*molality*phi),
    dimensionlessExcessGibbsPerKgWater: gex[0], excessGibbsJPerKgWater:R*temperatureK*gex[0],
    excessEnthalpyJPerKgWater:-R*temperatureK**2*gex[1],
    excessHeatCapacityJPerKgWaterK:-R*(2*temperatureK*gex[1]+temperatureK**2*gex[2]),
    gibbsTemperatureDerivatives:gex,logMeanActivityTemperatureDerivatives:logGammaDerivatives };
}

// Saturation occurs at finite concentration; analytic concentration derivatives avoid a differencing step.
export function saturationActivitySlope(model,temperatureK,pressurePa,molality) {
  const p=binaryModifiedPitzer(model,temperatureK,pressurePa,molality).parameters;
  const m=d2(molality,1),r=pow(m,.5),x=mul(model.alpha1,r),y=mul(model.alpha2,r);
  const ex=exp(mul(-1,x)),ey=exp(mul(-1,y));
  const integral1=div(add(1,mul(-1,mul(add(1,x),ex))),pow(x,2));
  const integral3=div(add(6,mul(-1,mul(sum([6,mul(6,y),mul(3,pow(y,2)),pow(y,3)]),ey))),pow(y,4));
  const logGamma=sum([
    mul(-p.aPhi,add(div(r,add(1,mul(model.b,r))),mul(2/model.b,
      // log(1+b sqrt(m)) derivatives are written directly here.
      [Math.log1p(model.b*r[0]),model.b*r[1]/(1+model.b*r[0]),
       model.b*r[2]/(1+model.b*r[0])-(model.b*r[1]/(1+model.b*r[0]))**2]))),
    mul(m,add(2*p.beta0,mul(p.beta1,add(mul(2,integral1),ex)))),
    mul(pow(m,2),add(3*p.c0,mul(p.c1,add(mul(4,integral3),mul(2,ey)))))
  ]);
  return 2/molality+2*logGamma[1];
}
