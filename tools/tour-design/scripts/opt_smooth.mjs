// Hill-climbing optimizer on the parameters of the smooth circuit (curve_smooth.mjs).
// node opt_smooth.mjs params_in.json iters params_out.json [seed]
import { simulate } from './simlib.mjs';
import { build } from './curve_smooth.mjs';
import fs from 'fs';

// Visual targets per stage (world coords): [point, weight, maxDist]
export const T = {
  0: [[[105000, 110000, 30000], 1, 330000], [[20000, 70000, 0], 0.4, 330000], [[200000, 90000, 130000], 0.4, 330000]],
  1: [[[27000, 31500, 2000], 1, 160000], [[80000, 21000, 2000], 1, 200000], [[130000, 10500, 3000], 0.6, 250000]],
  2: [[[24000, 70000, 0], 3, 42000], [[21100, 90000, 0], 1, 50000]],
  3: [[[40500, 168000, 2000], 2, 80000], [[34000, 120000, 3000], 0.6, 90000]],
  4: [[[75000, 115000, 25000], 1, 110000]],
  5: [[[98500, 190000, 40000], 2, 80000]],
  6: [[[175000, 125000, 25000], 2, 90000]],
  7: [[[203000, 85000, 150000], 2, 90000]],
  8: [[[150000, 110000, 60000], 0.3, 330000]],
};
const MINI = 31, MAXI = 44;

function viewPenalty(pos, heading, tgt, w, maxd) {
  const fx = -Math.sin(heading), fz = -Math.cos(heading);
  const dx = tgt[0] - pos[0], dz = tgt[2] - pos[2], dy = tgt[1] - pos[1];
  const hd = Math.hypot(dx, dz);
  const ang = Math.abs(Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz)) * 180 / Math.PI;
  const vang = Math.abs(Math.atan2(dy, hd)) * 180 / Math.PI;
  const dist = Math.hypot(dx, dy, dz);
  let p = 0;
  if (ang > 38) p += ((ang - 38) / 10) ** 2;
  if (vang > 38) p += ((vang - 38) / 8) ** 2;
  if (dist > maxd) p += ((dist - maxd) / 15000) ** 2;
  if (dist < 20000) p += ((20000 - dist) / 8000) ** 2;
  return w * p;
}

export function score(p, verbose = false) {
  const c = build(p);
  const r = simulate(c, 60);
  const n = c.stages.length - 1;
  let s = 0; const rep = [];
  if (r.events.length < n) return { s: 1e6 + (n - r.events.length) * 1e4, r, c };
  const ev = r.events;
  for (let i = 0; i < n; i++) {
    const end = i + 1 < n ? ev[i + 1].t : r.pauseAt;
    const iv = end - ev[i].t;
    if (iv < MINI) s += ((MINI - iv) / 2) ** 2 * 3;
    if (iv > MAXI) s += ((iv - MAXI) / 4) ** 2;
    let vp = 0;
    for (const [tg, w, md] of T[i]) vp += viewPenalty(ev[i].pos, ev[i].heading, tg, w, md);
    for (const dt of [10, 18]) {
      const lg = r.log.find(l => l.t >= ev[i].t + dt);
      if (lg) for (const [tg, w, md] of T[i]) vp += 0.5 * viewPenalty(lg.p, lg.h, tg, w, md);
    }
    s += vp;
    rep.push({ i, title: c.stages[i].title, t: +ev[i].t.toFixed(1), iv: +iv.toFixed(1), head: +(ev[i].heading * 180 / Math.PI).toFixed(1), vp: +vp.toFixed(2), pos: ev[i].pos.map(v => Math.round(v / 1000)) });
  }
  // stay above the 2021 planes when describing them
  if (ev[6].pos[1] < 135000) s += ((135000 - ev[6].pos[1]) / 5000) ** 2;
  for (const dt of [10, 18]) {
    const lg = r.log.find(l => l.t >= ev[6].t + dt);
    if (lg && lg.p[1] < 135000) s += ((135000 - lg.p[1]) / 5000) ** 2;
  }
  if (ev[0].t > 35) s += ((ev[0].t - 35) / 3) ** 2;
  if (ev[0].t < 24) s += ((24 - ev[0].t) / 3) ** 2;
  if (r.maxRate > 2.5) s += ((r.maxRate - 2.5) * 2) ** 2;
  if (r.real > 400) s += ((r.real - 400) / 10) ** 2;
  // smoothness: heading must turn one way only (right = yaw decreasing), and turn rate must vary slowly
  let back = 0, jerk = 0, prev = null;
  for (let i = 1; i < r.log.length; i++) {
    const a = r.log[i - 1], b = r.log[i];
    let dh = b.h - a.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const rate = dh / (b.t - a.t) * 180 / Math.PI;
    if (rate > 0.25) back += (rate - 0.25) ** 2;
    if (prev !== null) jerk += ((rate - prev) / (b.t - a.t)) ** 2;
    prev = rate;
  }
  s += back * 2 + jerk * 0.5;
  // slope of the polyline through the waypoints
  const W = [c.camera.pos, ...c.stages.map(st => st.w)];
  for (let i = 1; i < W.length; i++) {
    const h = Math.hypot(W[i][0] - W[i - 1][0], W[i][2] - W[i - 1][2]), v = Math.abs(W[i][1] - W[i - 1][1]);
    if (v > 1.0 * h) s += ((v - h) / 10000) ** 2;
  }
  if (verbose) return { s, r, c, rep, back, jerk };
  return { s, r, c };
}

const clone = o => JSON.parse(JSON.stringify(o));
if (process.argv[1].endsWith('opt_smooth.mjs')) {
  const init = JSON.parse(fs.readFileSync(process.argv[2]));
  const iters = +(process.argv[3] || 400);
  const out = process.argv[4] || '/tmp/p_best.json';
  let rng = +(process.argv[5] || 12345);
  const rand = () => { rng = (rng * 1103515245 + 12345) % 2147483648; return rng / 2147483648; };
  const gauss = () => { let u = 0; while (u === 0) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); };
  let cur = clone(init), best = score(cur), sigma = 1;
  // scalar accessors: [get, set, scale]
  const keys = [];
  keys.push(['x0', 8000], ['z0', 8000], ['y0', 4000], ['phi0', 0.06], ['exitGap', 8000], ['yExit', 6000]);
  init.dphi.forEach((_, k) => keys.push([`dphi.${k}`, 0.06]));
  init.ds.forEach((_, k) => keys.push([`ds.${k}`, 6000]));
  init.ys.forEach((_, k) => keys.push([`ys.${k}`, 5000]));
  const get = (o, k) => k.includes('.') ? o[k.split('.')[0]][+k.split('.')[1]] : o[k];
  const set = (o, k, v) => { if (k.includes('.')) o[k.split('.')[0]][+k.split('.')[1]] = v; else o[k] = v; };
  for (let it = 0; it < iters; it++) {
    const cand = clone(cur);
    const nmut = 1 + Math.floor(rand() * 3);
    for (let j = 0; j < nmut; j++) {
      const [k, sc] = keys[Math.floor(rand() * keys.length)];
      set(cand, k, get(cand, k) + gauss() * sc * sigma);
    }
    const sc = score(cand);
    if (sc.s < best.s) { best = sc; cur = cand; }
    if (it % 100 === 0) { console.log(it, best.s.toFixed(2), best.r.real.toFixed(0), best.r.maxRate.toFixed(2)); sigma *= 0.92; }
  }
  const fin = score(cur, true);
  console.log(JSON.stringify({ s: +fin.s.toFixed(2), real: +fin.r.real.toFixed(1), L: Math.round(fin.r.L), maxRate: +fin.r.maxRate.toFixed(2), back: +fin.back.toFixed(2), jerk: +fin.jerk.toFixed(2) }));
  for (const x of fin.rep) console.log(JSON.stringify(x));
  fs.writeFileSync(out, JSON.stringify(cur, null, 1));
  fs.writeFileSync(out.replace('.json', '_cfg.json'), JSON.stringify({ camera: fin.c.camera, stages: fin.c.stages }, null, 1));
}
