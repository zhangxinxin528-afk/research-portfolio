// Value, first derivative and second derivative with respect to temperature.
export const d2 = (v, first = 0, second = 0) => [v, first, second];
const as = x => typeof x === 'number' ? d2(x) : x;
export function add(a, b) { a = as(a); b = as(b); return a.map((x, i) => x + b[i]); }
export function mul(a, b) { a = as(a); b = as(b); return [a[0]*b[0], a[1]*b[0]+a[0]*b[1], a[2]*b[0]+2*a[1]*b[1]+a[0]*b[2]]; }
export function pow(a, n) { a = as(a); return [a[0]**n, n*a[0]**(n-1)*a[1], n*a[0]**(n-1)*a[2]+n*(n-1)*a[0]**(n-2)*a[1]**2]; }
export const div = (a, b) => mul(a, pow(b, -1));
export function exp(a) { a = as(a); const e = Math.exp(a[0]); return [e,e*a[1],e*(a[2]+a[1]**2)]; }
export const sum = terms => terms.reduce(add, d2(0));

// Fixed Gauss-Legendre quadrature, using symmetric nodes, on a smooth bounded interval.
const nodes = [.09501250983763744,.2816035507792589,.4580167776572274,.6178762444026438,
  .755404408355003,.8656312023878318,.9445750230732326,.9894009349916499];
const weights = [.1894506104550685,.1826034150449236,.1691565193950025,.1495959888165767,
  .1246289712555339,.0951585116824928,.0622535239386479,.0271524594117541];
export function integrate16(fn, a, b) {
  const middle = (a+b)/2, half = (b-a)/2;
  return half * nodes.reduce((result,x,i) => result+weights[i]*(fn(middle-half*x)+fn(middle+half*x)),0);
}
