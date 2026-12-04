// Parametric smooth circuit for La Sagrada Bitcoinica.
// Horizontal path: heading phi(s) (math angle in the x-z plane, phi increasing = turning right on screen)
// interpolated with a monotone cubic through knots, then integrated. Altitude: monotone cubic through
// one keyframe per stage. Stage waypoints are points of this curve.

export const TITLES = ['Intro', 'Staircase', 'Faucet', 'Tower', 'Vaults', 'Spire', 'Planes', 'Buttress', 'Closing', 'Exit'];

// Fritsch-Carlson monotone cubic interpolation
export function pchip(xs, ys) {
  const n = xs.length, h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h[i] = xs[i + 1] - xs[i]; d[i] = (ys[i + 1] - ys[i]) / h[i]; }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
  }
  return x => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1] + m[n - 1] * (x - xs[n - 1]);
    let i = 0; while (x > xs[i + 1]) i++;
    const t = (x - xs[i]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

// p = {x0, z0, y0, phi0, dphi: [K increments >= 0], ds: [9 stage spacings], exitGap, ys: [9 stage altitudes], yExit}
export function build(p, straight = 55000) {
  const sSt = []; let acc = 0;
  for (const d of p.ds) { acc += Math.abs(d); sSt.push(acc); }
  const sEnd = acc + Math.abs(p.exitGap);
  const K = p.dphi.length;
  const ks = [0, straight], kp = [p.phi0, p.phi0];
  let phi = p.phi0;
  for (let k = 0; k < K; k++) { phi += Math.abs(p.dphi[k]); ks.push(straight + (k + 1) * (sEnd - straight) / K); kp.push(phi); }
  const head = pchip(ks, kp);
  const yk = [0, straight, ...sSt, sEnd], yv = [p.y0, p.y0, ...p.ys, p.yExit];
  const alt = pchip(yk, yv);
  const step = 250, pts = [];
  let x = p.x0, z = p.z0;
  for (let s = 0; s <= sEnd + step; s += step) {
    pts.push([x, alt(s), z]);
    const a = head(s + step / 2); x += Math.cos(a) * step; z += Math.sin(a) * step;
  }
  const at = s => pts[Math.min(pts.length - 1, Math.round(s / step))];
  const phi0 = p.phi0, fx = Math.cos(phi0), fz = Math.sin(phi0);
  const camera = { pos: [p.x0, p.y0, p.z0], yaw: Math.atan2(-fx, -fz) };
  const stages = [...sSt, sEnd].map((s, i) => ({ title: TITLES[i], w: at(s).map(v => Math.round(v)) }));
  return { camera, stages, pts, sSt, sEnd };
}
