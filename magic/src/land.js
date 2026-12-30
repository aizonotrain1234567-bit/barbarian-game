// 大地と水。高さの表（1.6m格子）と、その上を流れる浅い水。呪文は大地を削り、水を注ぎ、岩はせき止める。
const { hypot, min, max, sin, cos, abs, floor, PI, sqrt } = Math; export const N = 513, CELL = 1.6, HALF = (N - 1) * CELL / 2, EDGE = 372;
const clamp = (v, a, b) => min(b, max(a, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const hash = (x, z) => { const s = sin(x * 127.1 + z * 311.7) * 43758.5453; return s - floor(s); }, noise = (x, z) => { const i = floor(x), j = floor(z), u = ss(0, 1, x - i), v = ss(0, 1, z - j); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1; };
/** 折れ線までの [距離, 進み0..1] */
export function along(line, x, z) { let best = 1e9, at = 0, L = 0; const len = line.slice(1).map((p, i) => hypot(p[0] - line[i][0], p[1] - line[i][1])), all = len.reduce((a, b) => a + b); line.slice(1).forEach((p, i) => { const [ax, az] = line[i], dx = p[0] - ax, dz = p[1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (len[i] ** 2), 0, 1), d = hypot(x - ax - dx * t, z - az - dz * t); if (d < best) { best = d; at = (L + len[i] * t) / all; } L += len[i]; }); return [best, at]; }
export const RIVER = [[-70, 392], [-52, 300], [-8, 225], [34, 160], [78, 90], [98, 20], [104, -40], [122, -92], [165, -140]], LAKE = { x: 172, z: -160, r: 82, y: 2 }, ISLE = { x: 146, z: -142 }, GORGE = [[-330, -52], [-215, -78], [-140, -84], [-70, -98], [-28, -120]], BRIDGE = { x: -140, z: -84 }, FIELD = { x: 62, z: -14, r: 15 }, WHEEL = { x: 24, z: 104 }, DITCH = [[18, 146], [10, 128], [24, 104], [48, 84], [80, 76]], HAMLET = { x: -40, z: -214, r: 24 }, SUMP = { x: 6, z: -252, r: 24 }, VILLAGE = { x: -112, z: 52 }, MINE = { x: -262, z: 128 }, TOWER = { x: 142, z: 178 }, FOLD = { x: -224, z: -212 }, GIANT = { x: 226, z: 66 };
/** 詠み石の場所。道から外れた、平らな所 */
export const STONES = [[86, -284], [-56, 256], [262, 180], [-328, -8], [218, 6], [-114, -308]];
export const ROADS = [[[0, 0], [-55, 26], [-112, 40], [-190, 88], [-250, 124]], [[0, 0], [-62, -34], [-136, -62], [-143, -108], [-180, -160], [-216, -196]], [[0, 0], [40, -8], [74, -46], [96, -104]], [[0, 0], [14, 48], [22, 92]], [[-143, -108], [-90, -168], [-52, -192]], [[96, 6], [150, 40], [214, 64]], [[150, 40], [146, 110], [142, 168]]];
const macro = (z) => 8 + z * .05, bedOf = (x, z) => macro(z) - 3.8;
function raw(x, z) {
  const m = macro(z); let h = m + noise(x * .012, z * .012) * 6 + noise(x * .035 + 9, z * .035) * 2.2 + noise(x * .1, z * .1) * .5; const flat = (cx, cz, r0, r1, y) => { h = mix(y, h, ss(r0, r1, hypot(x - cx, z - cz))); };
  flat(0, 0, 18, 52, macro(0) + .5); flat(VILLAGE.x, VILLAGE.z, 26, 58, macro(VILLAGE.z) + 1); flat(GIANT.x, GIANT.z, 26, 60, macro(GIANT.z) + 1); flat(FOLD.x, FOLD.z, 32, 64, macro(FOLD.z) + 2); flat(TOWER.x, TOWER.z, 14, 40, macro(TOWER.z) + 3); flat(MINE.x + 12, MINE.z - 4, 12, 34, macro(MINE.z) + 2);
  const [rd] = along(ROADS[0], x, z); h = mix(h, m + (h - m) * .55, 1 - ss(3, 16, min(rd, 99)));
  { const [d] = along(RIVER, x, z), b = bedOf(x, z); h = mix(max(h, b + 3.6), h, ss(18, 60, d)); h = mix(b, h, ss(5.5, 15, d)); }
  { const [d] = along(GORGE, x, z), e = 1 - ss(7.6, 11, d); const top = mix(macro(-84) + 1.2, h, ss(12, 40, d)); h = mix(top, macro(-84) - 19, e); }
  flat(FIELD.x, FIELD.z, FIELD.r, FIELD.r + 9, bedOf(FIELD.x, FIELD.z) + .15); { const [d, t] = along(DITCH, x, z); if (t > .1) h = min(h, mix(mix(bedOf(0, 146) + .3, bedOf(80, 76) + .1, t), h + 9, ss(2.6, 7, d))); }
  { const d = hypot(x - HAMLET.x, z - HAMLET.z), y = macro(HAMLET.z) + 1; h = mix(y, h, ss(HAMLET.r + 14, HAMLET.r + 40, d)); h = mix(y - 3.2, h, ss(HAMLET.r - 5, HAMLET.r + 5, d)); } flat(SUMP.x, SUMP.z, SUMP.r - 9, SUMP.r + 5, macro(HAMLET.z) - 15);
  { const d = hypot(x - LAKE.x, z - LAKE.z) + noise(x * .03, z * .03) * 7; h = mix(-6, h, ss(LAKE.r - 18, LAKE.r + 14, d)); h = mix(LAKE.y + 2.4, h, ss(7, 17, hypot(x - ISLE.x, z - ISLE.z))); }
  { const d = hypot(x - MINE.x, z - MINE.z); if (x < MINE.x + 3) h += (1 - ss(10, 46, d)) * 17 * ss(3, -7, x - MINE.x); }
  const e = hypot(x, z); h += ss(EDGE - 40, EDGE + 28, e) ** 1.4 * (46 + noise(x * .02, z * .02) * 20) * (along(RIVER, x, z)[0] < 24 && z > 300 ? .12 : 1); return h;
}
export class Land {
  constructor() {
    const n = N * N; this.h = new Float32Array(n); this.w = new Float32Array(n); this.ob = new Float32Array(n); this.fx = new Float32Array(n); this.fz = new Float32Array(n); this.dirty = null; this.seedTemp = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.h[j * N + i] = raw(i * CELL - HALF, j * CELL - HALF);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i * CELL - HALF, z = j * CELL - HALF, k = j * N + i, [d] = along(RIVER, x, z); if (hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 22) this.w[k] = max(0, LAKE.y - this.h[k]); if (d < 13) this.w[k] = max(this.w[k], bedOf(x, z) + 1.35 - this.h[k], 0); const g = along(GORGE, x, z)[0]; if (g < 11) this.w[k] = max(0, macro(-84) - 17.4 - this.h[k]); if (hypot(x - HAMLET.x, z - HAMLET.z) < HAMLET.r + 8) this.w[k] = max(0, macro(HAMLET.z) - .1 - this.h[k]); }
    this.lake = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i * CELL - HALF, z = j * CELL - HALF; if (hypot(x - LAKE.x, z - LAKE.z) < 56) this.lake.push(j * N + i); } this.spring = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i * CELL - HALF, z = j * CELL - HALF; if (z > 330 && z < 350 && along(RIVER, x, z)[0] < 6) this.spring.push(j * N + i); }
    this.level0 = this.spring.map((k) => this.w[k]); for (let i = 0; i < 90; i++) this.flow(1 / 15, 1, N - 2, 1, N - 2); this.w0 = this.w.slice(); this.h0 = this.h.slice();
  }
  idx(x, z) { return clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1); }
  bi(A, x, z) { const X = clamp((x + HALF) / CELL, 0, N - 1.001), Z = clamp((z + HALF) / CELL, 0, N - 1.001), i = X | 0, j = Z | 0, u = X - i, v = Z - j, k = j * N + i; return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + N] * (1 - u) + A[k + N + 1] * u) * v; }
  ground(x, z) { return this.bi(this.h, x, z); }
  depth(x, z) { return this.w[this.idx(x, z)]; }
  /** 水面の高さ。水が無ければ -Infinity */
  surf(x, z) { const k = this.idx(x, z); return this.w[k] > .06 ? this.h[k] + this.ob[k] + this.w[k] : -Infinity; }
  vel(x, z) { const k = this.idx(x, z), d = max(.25, this.w[k]) * CELL; return [clamp((this.fx[k] + this.fx[k - 1] || 0) / 2 / d, -7, 7), clamp((this.fz[k] + this.fz[k - N] || 0) / 2 / d, -7, 7)]; }
  flow(dt, i0, i1, j0, j1) {
    const { h, w, ob, fx, fz } = this, g = 9.8, fr = 1 - dt * .55; for (let j = j0; j <= j1; j++) { let k = j * N + i0; for (let i = i0; i <= i1; i++, k++) { const a = w[k], b = w[k + 1], c = w[k + N]; if (a <= 0 && b <= 0 && c <= 0) { fx[k] = fz[k] = 0; continue; } const H = h[k] + ob[k] + a; { const q = H - h[k + 1] - ob[k + 1] - b, d = q > 0 ? a : b; fx[k] = d > 0 ? fx[k] * fr + dt * g * (d < 3 ? d : 3) * q : 0; } { const q = H - h[k + N] - ob[k + N] - c, d = q > 0 ? a : c; fz[k] = d > 0 ? fz[k] * fr + dt * g * (d < 3 ? d : 3) * q : 0; } } }
    const s = dt / (CELL * CELL) * CELL; for (let j = j0; j <= j1; j++) { let k = j * N + i0; for (let i = i0; i <= i1; i++, k++) { const a = fx[k], b = fx[k - 1], c = fz[k], d = fz[k - N]; const out = ((a > 0 ? a : 0) - (b < 0 ? b : 0) + (c > 0 ? c : 0) - (d < 0 ? d : 0)) * s; if (out > w[k]) { const q = w[k] / out; if (a > 0) fx[k] *= q; if (b < 0) fx[k - 1] *= q; if (c > 0) fz[k] *= q; if (d < 0) fz[k - N] *= q; } } }
    for (let j = j0; j <= j1; j++) { let k = j * N + i0; for (let i = i0; i <= i1; i++, k++) { const v = (fx[k - 1] - fx[k] + fz[k - N] - fz[k]) * s; let q = w[k] + v; if (q < .2 && q > 0) q -= dt * .006; w[k] = q > .002 ? q : 0; } }
    for (const k of this.lake) w[k] = max(0, LAKE.y - h[k]); this.spring.forEach((k, i) => { w[k] = max(w[k], this.level0[i]); });
  }
  /** 見えている範囲だけ流す（外は止まったまま＝上流は枯れない） */
  step(dt, x, z, R = 88) { const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL); this.win = [max(1, i - R), min(N - 2, i + R), max(1, j - R), min(N - 2, j + R)]; this.flow(dt, ...this.win); }
  each(x, z, r, f) { const i0 = max(1, Math.ceil((x - r + HALF) / CELL)), i1 = min(N - 2, floor((x + r + HALF) / CELL)), j0 = max(1, Math.ceil((z - r + HALF) / CELL)), j1 = min(N - 2, floor((z + r + HALF) / CELL)); let n = 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const X = i * CELL - HALF, Z = j * CELL - HALF, d = hypot(X - x, Z - z); if (d <= r) { f(j * N + i, d, X, Z); n++; } } return n; }
  touch(x, z, r) { const b = [x - r, x + r, z - r, z + r]; this.dirty = this.dirty ? [min(this.dirty[0], b[0]), max(this.dirty[1], b[1]), min(this.dirty[2], b[2]), max(this.dirty[3], b[3])] : b; }
  /** せき止める物（岩の壁・大岩）を格子に写す */
  block(solids, rocks, x, z) { for (const k of this.seedTemp) this.ob[k] = 0; this.seedTemp = []; const put = (k, top) => { const v = top - this.h[k]; if (v > this.ob[k]) { if (!this.ob[k]) this.seedTemp.push(k); const was = this.ob[k]; this.ob[k] = v; if (this.w[k] > 0) this.w[k] = max(0, this.w[k] - (v - was)); } }; for (const s of solids) { if (s.delay > 0 || s.soft || s.y > this.ground(s.x, s.z) + .9 || abs(s.x - x) > 150 || abs(s.z - z) > 150) continue; const c = cos(s.yaw), n = sin(s.yaw), top = s.y + s.h * s.g; this.each(s.x, s.z, hypot(s.w, s.d) / 2 + 1.2, (k, d, X, Z) => { const dx = X - s.x, dz = Z - s.z; if (abs(dx * c - dz * n) < s.w / 2 + .75 && abs(dx * n + dz * c) < s.d / 2 + .75) put(k, top); }); } for (const r of rocks) if (r.r > .75 && !r.held && !r.stuck && r.m === 'rock' && r.sleep) this.each(r.x, r.z, r.r * .85 + .3, (k) => put(k, r.y + r.r * .7)); }
}
