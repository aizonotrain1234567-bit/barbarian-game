import { CELL } from './config.js';
import { FLOORS } from '../data/floors.js';
import { fbm, hash2, mulberry32, clamp } from './rng.js';

export const TILE = { OPEN: 0, CLIFF: 1, WATER: 2, TREE: 3, ROCK: 4, WALL: 5 };

/** 固定シードから毎回同じ地形を作る。ロジックは2Dグリッド、起伏は heightAt（見た目用）。 */
export class GameMap {
  constructor(floor) {
    const def = FLOORS[floor];
    this.floor = floor; this.def = def; this.n = def.size; this.half = (def.size * CELL) / 2;
    this.tiles = new Uint8Array(this.n * this.n);
    this.road = new Uint8Array(this.n * this.n);
    this.pois = def.pois;
    this.poi = Object.fromEntries(def.pois.map((p) => [p.id, p]));
    if (floor === 0) this.#town(); else this.#dungeon();
    this.spawnSlots = this.#spawns();
    this.chests = def.chests.map(([x, z], i) => { const p = this.nearestOpen(x, z); return { id: `c${floor}_${i}`, x: p.x, z: p.z }; });
    this.#initPath();
  }
  idx(cx, cz) { return cz * this.n + cx; }
  cx(x) { return Math.floor((x + this.half) / CELL); }
  wx(c) { return (c + .5) * CELL - this.half; }
  tileAt(x, z) {
    const a = this.cx(x), b = this.cx(z);
    return a < 0 || b < 0 || a >= this.n || b >= this.n ? TILE.CLIFF : this.tiles[b * this.n + a];
  }
  blocked(x, z, flying = false) {
    const t = this.tileAt(x, z);
    return flying ? t === TILE.CLIFF || t === TILE.WALL : t !== TILE.OPEN;
  }
  /** 射線を遮るのは崖と建物のみ */
  opaque(x, z) { const t = this.tileAt(x, z); return t === TILE.CLIFF || t === TILE.WALL; }
  heightAt(x, z) {
    if (this.floor === 0) return 0;
    const s = this.def.seed;
    return (fbm(x * .018 + 50, z * .018 + 50, s + 5) - .5) * 6 + (fbm(x * .07, z * .07, s + 9) - .5) * .7;
  }

  #town() {
    const n = this.n;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const wx = this.wx(x), wz = this.wx(z);
      if (Math.max(Math.abs(wx), Math.abs(wz)) > 34) this.tiles[this.idx(x, z)] = TILE.WALL;
      if (Math.abs(wx) < 3 || Math.hypot(wx, wz) < 12) this.road[this.idx(x, z)] = 1;
      if (Math.max(Math.abs(wx), Math.abs(wz)) > 28 && this.tiles[this.idx(x, z)] === 0 && Math.abs(wx) > 8 && hash2(x, z, 3) < .35) this.tiles[this.idx(x, z)] = TILE.TREE;
    }
    for (const [bx, bz, w, d] of this.def.buildings) this.#rect(bx, bz, w, d, TILE.WALL);
  }
  #rect(bx, bz, hw, hd, t) {
    for (let z = this.cx(bz - hd); z <= this.cx(bz + hd - .01); z++) for (let x = this.cx(bx - hw); x <= this.cx(bx + hw - .01); x++) this.tiles[this.idx(x, z)] = t;
  }
  #dungeon() {
    const { n, def } = this, s = def.seed;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = this.idx(x, z), edge = Math.min(x, z, n - 1 - x, n - 1 - z);
      const v = fbm(x * .085, z * .085, s);
      let t = TILE.OPEN;
      if (edge < 3 || v > def.density + .09 + Math.min(edge, 8) * .004) t = TILE.CLIFF;
      else if (def.theme !== 'canyon' && fbm(x * .06, z * .06, s + 31) < (def.theme === 'swamp' ? .33 : .25)) t = TILE.WATER;
      else {
        const h = hash2(x, z, s + 3), forest = fbm(x * .05, z * .05, s + 77);
        if (h < (forest > .52 ? .16 : .045)) t = def.theme === 'canyon' ? TILE.ROCK : (hash2(x, z, s + 4) < .16 ? TILE.ROCK : TILE.TREE);
      }
      this.tiles[i] = t;
    }
    for (const [a, b] of def.roads) this.#carveRoad(this.poi[a], this.poi[b]);
    for (const p of def.pois) this.#clearing(p);
    // 入口から到達できない領域は崖で埋め、閉じ込めを無くす
    const seen = new Uint8Array(n * n), st = [this.idx(this.cx(def.entry[0]), this.cx(def.entry[1]))];
    seen[st[0]] = 1;
    while (st.length) {
      const i = st.pop();
      for (const d of [1, -1, n, -n]) if (!seen[i + d] && this.tiles[i + d] === TILE.OPEN) { seen[i + d] = 1; st.push(i + d); }
    }
    for (let i = 0; i < n * n; i++) if (this.tiles[i] === TILE.OPEN && !seen[i]) this.tiles[i] = TILE.CLIFF;
  }
  #carveRoad(a, b) {
    const s = this.def.seed, len = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
    for (let d = 0; d <= len; d += 1) {
      const t = d / len, w = (fbm(d * .025 + a.x, b.z * .1, s + 60) - .5) * 44 * Math.sin(t * Math.PI);
      const x = a.x + (b.x - a.x) * t + nx * w, z = a.z + (b.z - a.z) * t + nz * w;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const cx = this.cx(x) + dx, cz = this.cx(z) + dz, r = Math.hypot(dx, dz);
        if (cx < 3 || cz < 3 || cx >= this.n - 3 || cz >= this.n - 3) continue;
        if (r <= 2.3) this.tiles[this.idx(cx, cz)] = TILE.OPEN;
        if (r <= 1.1) this.road[this.idx(cx, cz)] = 1;
      }
    }
  }
  #clearing(p) {
    const s = this.def.seed, r = p.r / CELL;
    for (let dz = -Math.ceil(r); dz <= r; dz++) for (let dx = -Math.ceil(r); dx <= r; dx++) {
      const cx = this.cx(p.x) + dx, cz = this.cx(p.z) + dz, d = Math.hypot(dx, dz);
      if (cx < 3 || cz < 3 || cx >= this.n - 3 || cz >= this.n - 3) continue;
      if (d > r * (.85 + hash2(cx, cz, s) * .2)) continue;
      const i = this.idx(cx, cz);
      this.tiles[i] = TILE.OPEN;
      if (p.kind === 'ruin' && !this.road[i] && d > r * .35 && hash2(cx >> 1, cz >> 1, s + 21) < .13) this.tiles[i] = TILE.WALL;
      if (p.kind === 'wild' && !this.road[i] && d > 2 && hash2(cx, cz, s + 23) < .035) this.tiles[i] = this.def.theme === 'canyon' ? TILE.ROCK : TILE.TREE;
      if (p.water && d < p.water / CELL && !this.road[i]) this.tiles[i] = TILE.WATER;
      if (p.lava && d < p.lava / CELL && !this.road[i]) this.tiles[i] = TILE.WATER;
    }
  }
  #spawns() {
    const rng = mulberry32(this.def.seed + 999), out = [];
    this.def.spawns.forEach(([species, x, z, n, r]) => {
      for (let i = 0; i < n; i++) {
        let p = null;
        for (let k = 0; k < 30 && !p; k++) {
          const a = rng() * 6.283, d = Math.sqrt(rng()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
          if (!this.blocked(px, pz) && !out.some((o) => Math.hypot(o.x - px, o.z - pz) < 2)) p = { x: px, z: pz };
        }
        p ??= this.nearestOpen(x, z);
        out.push({ id: `s${this.floor}_${out.length}`, species, x: p.x, z: p.z });
      }
    });
    return out;
  }
  nearestOpen(x, z) {
    if (!this.blocked(x, z)) return { x, z };
    for (let r = 1; r < 40; r++) for (let a = 0; a < 16; a++) {
      const px = x + Math.cos(a / 16 * 6.283) * r, pz = z + Math.sin(a / 16 * 6.283) * r;
      if (!this.blocked(px, pz)) return { x: px, z: pz };
    }
    return { x: this.def.entry[0], z: this.def.entry[1] };
  }

  /** 円 vs グリッドの滑り移動 */
  move(e, dx, dz) {
    const r = Math.min(e.r ?? .4, .7), fly = !!e.flying;
    const free = (x, z) => !this.blocked(x - r, z - r, fly) && !this.blocked(x + r, z - r, fly) && !this.blocked(x - r, z + r, fly) && !this.blocked(x + r, z + r, fly);
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .8));
    let hit = false;
    if (!free(e.x, e.z)) { // 押し込まれた等で埋まった場合は開けた場所へ
      const p = this.nearestFree(e.x, e.z, free); e.x += (p.x - e.x) * .5; e.z += (p.z - e.z) * .5;
    }
    for (let i = 0; i < steps; i++) {
      const sx = dx / steps, sz = dz / steps;
      if (free(e.x + sx, e.z + sz)) { e.x += sx; e.z += sz; continue; }
      hit = true;
      if (free(e.x + sx, e.z)) e.x += sx; else if (free(e.x, e.z + sz)) e.z += sz; else break;
    }
    return hit;
  }
  nearestFree(x, z, free) {
    for (let r = .25; r < 12; r += .25) for (let a = 0; a < 12; a++) {
      const px = x + Math.cos(a / 12 * 6.283) * r, pz = z + Math.sin(a / 12 * 6.283) * r;
      if (free(px, pz)) return { x: px, z: pz };
    }
    return { x: this.def.entry[0], z: this.def.entry[1] };
  }
  /** a→b を歩いて直進できるか（幅つき） */
  walkable(ax, az, bx, bz, r = .5, fly = false) {
    const d = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(d / .9)), ox = -(bz - az) / (d || 1) * r, oz = (bx - ax) / (d || 1) * r;
    for (let i = 1; i <= k; i++) {
      const x = ax + (bx - ax) * i / k, z = az + (bz - az) * i / k;
      if (this.blocked(x + ox, z + oz, fly) || this.blocked(x - ox, z - oz, fly)) return false;
    }
    return true;
  }
  visible(ax, az, bx, bz) {
    const k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    for (let i = 1; i < k; i++) if (this.opaque(ax + (bx - ax) * i / k, az + (bz - az) * i / k)) return false;
    return true;
  }

  #initPath() {
    const m = this.n * this.n;
    this.g = new Float32Array(m); this.from = new Int32Array(m); this.stamp = new Uint32Array(m); this.closed = new Uint32Array(m); this.run = 0;
  }
  /** A*（8方向、角抜けなし）。戻り値は曲がり角だけに間引いた座標列。 */
  findPath(ax, az, bx, bz, maxNodes = 26000, fly = false) {
    const n = this.n, c = (v) => clamp(this.cx(v), 1, n - 2);
    const end0 = this.blocked(bx, bz, fly) ? this.nearestOpen(bx, bz) : { x: bx, z: bz };
    const st0 = this.blocked(ax, az, fly) ? this.nearestOpen(ax, az) : { x: ax, z: az };
    const start = this.idx(c(st0.x), c(st0.z)), goal = this.idx(c(end0.x), c(end0.z)), gx = goal % n, gz = (goal / n) | 0, run = ++this.run;
    const ok = (i) => { const t = this.tiles[i]; return fly ? t !== 1 && t !== 5 : t === 0; };
    const heap = [], f = [];
    const push = (i, v) => { let k = heap.length; heap.push(i); f.push(v); while (k) { const p = (k - 1) >> 1; if (f[p] <= v) break; heap[k] = heap[p]; f[k] = f[p]; k = p; } heap[k] = i; f[k] = v; };
    const pop = () => { const top = heap[0], li = heap.pop(), lf = f.pop(); const m = heap.length; if (m) { let k = 0; for (;;) { let q = 2 * k + 1; if (q >= m) break; if (q + 1 < m && f[q + 1] < f[q]) q++; if (f[q] >= lf) break; heap[k] = heap[q]; f[k] = f[q]; k = q; } heap[k] = li; f[k] = lf; } return top; };
    const h = (i) => { const dx = Math.abs(i % n - gx), dz = Math.abs(((i / n) | 0) - gz); return Math.max(dx, dz) + .414 * Math.min(dx, dz); };
    this.g[start] = 0; this.stamp[start] = run; this.from[start] = -1; push(start, h(start));
    let count = 0, best = start, bh = h(start);
    while (heap.length && count++ < maxNodes) {
      const i = pop();
      if (this.closed[i] === run) continue;
      this.closed[i] = run;
      const hi = h(i); if (hi < bh) { bh = hi; best = i; }
      if (i === goal) break;
      for (let k = 0; k < 8; k++) {
        const dx = [1, -1, 0, 0, 1, 1, -1, -1][k], dz = [0, 0, 1, -1, 1, -1, 1, -1][k], j = i + dx + dz * n;
        if (!ok(j) || this.closed[j] === run) continue;
        if (k > 3 && (!ok(i + dx) || !ok(i + dz * n))) continue;
        const g = this.g[i] + (k > 3 ? 1.414 : 1);
        if (this.stamp[j] !== run || g < this.g[j]) { this.g[j] = g; this.stamp[j] = run; this.from[j] = i; push(j, g + h(j) * 1.05); }
      }
    }
    const cells = []; for (let i = best; i !== -1; i = this.from[i]) cells.push(i);
    cells.reverse();
    const pts = cells.map((i) => ({ x: this.wx(i % n), z: this.wx((i / n) | 0) }));
    const out = []; let a = 0;
    while (a < pts.length - 1) { let b = Math.min(pts.length - 1, a + 14); while (b > a + 1 && !this.walkable(pts[a].x, pts[a].z, pts[b].x, pts[b].z, .75, fly)) b--; out.push(pts[b]); a = b; }
    return { points: out, reached: best === goal };
  }
}
