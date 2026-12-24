export function requireState(ok, message) {
  if (!ok) throw new RangeError(message);
}
export function root(f, lo, hi, tol=1e-11) {
  let a = f(lo), b = f(hi);
  if (!a && a===0) return lo;
  if (!b && b===0) return hi;
  requireState(Number.isFinite(a+b) && a*b < 0, 'No physical root in ['+lo+', '+hi+']. Check the specification.');
  for(let k=0;k<94;k++){
    const x=(lo+hi)/2, y=f(x);
    requireState(Number.isFinite(y),'Nonfinite residual.');
    if (y===0 || hi-lo<tol || x===lo || x===hi) return x;
    if ((y>0)===(a>0)) lo=x; else hi=x;
  }
  throw new Error('Bisection did not converge.');
}
export const clip=(x,l,h)=>Math.max(l, Math.min(h,x));
export const sum=xs=>xs.reduce((a,b)=>a+b,0);
export const maxAbs=xs=>Math.max(...xs.map(Math.abs));
export function linear(matrix, rhs) {
  const b=rhs.slice(), A=matrix.map(r=>r.slice()), n=b.length;
  for(let j=0;j<n;j++){
    let p=j;
    for(let i=j+1;i<n;i++) if(Math.abs(A[i][j])>Math.abs(A[p][j])) p=i;
    [A[j],A[p]]=[A[p],A[j]]; [b[j],b[p]]=[b[p],b[j]];
    requireState(Math.abs(A[j][j])>1e-15, 'Singular set of specifications.');
    for(let i=j+1;i<n;i++){
      if (A[i][j]===0) continue;
      const r=A[i][j]/A[j][j];
      for(let k=j+1;k<n;k++) A[i][k]-=r*A[j][k];
      b[i]-=r*b[j];
    }
  }
  for(let i=n-1;i>=0;i--){
    for(let k=i+1;k<n;k++) b[i]-=A[i][k]*b[k];
    b[i]/=A[i][i];
  }
  return b;
}
export function checkFinite(obj, where='result') {
  if (typeof obj==='number') requireState(Number.isFinite(obj),where+' is not finite.');
  else if(obj && typeof obj==='object') for(const [k,v] of Object.entries(obj)) checkFinite(v,where+'.'+k);
  return obj;
}
