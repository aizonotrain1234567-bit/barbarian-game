import * as THREE from 'three';
import { TILE } from '../core/map.js';
import { hash2, fbm } from '../core/rng.js';
import { MAT, merge, shade } from './geo.js';

export const THEMES = {
  town: { sky: 0x9cc3d8, fog: [55, 130], a: 0x8f9a5c, b: 0x7f8c52, road: 0xb8a27c, cliff: 0x7d756a, water: 0x3f8fb0, tree: 0x4f7d3a, trunk: 0x5d422c, sun: 0xfff0d0, amb: 0.95 },
  meadow: { sky: 0xa8cfdc, fog: [48, 135], a: 0x7fa045, b: 0x96ac4c, road: 0xb79c6a, cliff: 0x7f7565, water: 0x3a93b5, tree: 0x4b7f35, trunk: 0x5d422c, sun: 0xfff0cc, amb: 0.95 },
  swamp: { sky: 0x7f9a94, fog: [26, 88], a: 0x4d6a48, b: 0x5c7350, road: 0x7d7358, cliff: 0x4c5550, water: 0x2f5d58, tree: 0x355a45, trunk: 0x3b3026, sun: 0xd8ecd8, amb: 0.9 },
  canyon: { sky: 0xd98a5a, fog: [44, 125], a: 0xa65f3e, b: 0xb87248, road: 0xcf9a68, cliff: 0x7c3f30, water: 0xff5a1c, tree: 0xff8a3c, trunk: 0x6a3428, sun: 0xffd8b0, amb: 0.85 },
};

/** ロジックのグリッドから地形メッシュを組み立てる */
export function buildTerrain(map) {
  const n = map.n, H = map.half, T = THEMES[map.def.theme], g = new THREE.Group(), t = (x, z) => (x < 0 || z < 0 || x >= n || z >= n ? 1 : map.tiles[z * n + x]);
  const vs = n + 1, pos = new Float32Array(vs * vs * 3), col = new Float32Array(vs * vs * 3), c = new THREE.Color(), c2 = new THREE.Color();
  for (let z = 0; z < vs; z++) for (let x = 0; x < vs; x++) {
    const i = (z * vs + x) * 3, wx = x * 2 - H, wz = z * 2 - H, a = [t(x - 1, z - 1), t(x, z - 1), t(x - 1, z), t(x, z)];
    let h = map.heightAt(wx, wz); const cl = a.filter((v) => v === TILE.CLIFF).length, wa = a.every((v) => v === TILE.WATER), rd = (x && z && map.road[(z - 1) * n + x - 1] ? 1 : 0) + (x < n && z < n && map.road[z * n + x] ? 1 : 0);
    if (cl === 4) h += 3.2 + hash2(x, z, 5) * 2.6 + fbm(x * .12, z * .12, 9) * 4; if (wa) h -= 1.1;
    pos[i] = wx; pos[i + 1] = h; pos[i + 2] = wz;
    c.set(T.a).lerp(c2.set(T.b), fbm(wx * .06, wz * .06, 3) * 1.3 - .15); if (rd) c.lerp(c2.set(T.road), rd * .42); if (cl === 4) c.set(T.cliff).multiplyScalar(.85 + hash2(x, z, 6) * .3); else if (cl) c.lerp(c2.set(T.cliff), .45); if (wa) c.multiplyScalar(.5);
    c.multiplyScalar(.93 + hash2(x, z, 8) * .14); col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
  }
  // 32マスごとの区画に分割し、画面外は描かない
  const C = 32;
  for (let bz = 0; bz < n; bz += C) for (let bx = 0; bx < n; bx += C) {
    const p = [], q = []; const put = (x, z) => { const i = (z * vs + x) * 3; p.push(pos[i], pos[i + 1], pos[i + 2]); q.push(col[i], col[i + 1], col[i + 2]); };
    for (let z = bz; z < Math.min(n, bz + C); z++) for (let x = bx; x < Math.min(n, bx + C); x++) { put(x, z); put(x, z + 1); put(x + 1, z); put(x + 1, z); put(x, z + 1); put(x + 1, z + 1); }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(q, 3)); G.computeVertexNormals(); const m = new THREE.Mesh(G, MAT.solid); m.receiveShadow = true; g.add(m);
  }
  const groups = {}, put = (k, x, y, z, s, r, cc) => (groups[k] ??= []).push([x, y, z, s, r, cc]);
  const water = [];
  const th = map.def.theme;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const v = t(x, z), wx = map.wx(x), wz = map.wx(z), h = map.heightAt(wx, wz), r = hash2(x, z, 41);
    if (v === TILE.CLIFF && (t(x - 1, z) !== 1 || t(x + 1, z) !== 1 || t(x, z - 1) !== 1 || t(x, z + 1) !== 1)) put('cliff', wx, h + .9, wz, [2.9 + r, 3.4 + r * 2.4, 2.9 + r], r * 6.3, T.cliff);
    else if (v === TILE.WATER) { const y = h - .28, a = wx - 1, b = wx + 1, e = wz - 1, f = wz + 1; water.push(a, y, e, a, y, f, b, y, e, b, y, e, a, y, f, b, y, f); }
    else if (v === TILE.TREE) put(th === 'swamp' ? 'swampTree' : r < .4 ? 'tree2' : 'tree', wx, h, wz, 1 + r * .7, r * 6.3, null);
    else if (v === TILE.ROCK) put(th === 'canyon' && r < .45 ? 'crystal' : 'rock', wx, h, wz, .9 + r * .7, r * 6.3, null);
    else if (v === TILE.WALL && map.floor) put('ruin', wx, h, wz, [1, .55 + r * 1.1, 1], 0, null);
    else if (v === TILE.WALL) { const W = 34; if (Math.abs(wx) > W || Math.abs(wz) > W) put('rampart', wx, 0, wz, 1, 0, null); }
    else if (v === TILE.OPEN && map.floor && !map.road[z * n + x]) { if (r < .2) for (let k = 0; k < 2; k++) put('tuft', wx + hash2(x, z, 50 + k) * 2 - 1, h, wz + hash2(x, z, 60 + k) * 2 - 1, .6 + r * 3, r * 30 + k, null); }
  }
  const G = {
    cliff: merge([['rock', 1, [0, 0, 0], 0xffffff]]),
    tree: merge([['cyl', [.3, 1.4, .3], [0, .7, 0], T.trunk], ['cone', [2.3, 2.2, 2.3], [0, 2.1, 0], T.tree], ['cone', [1.7, 1.9, 1.7], [0, 3.2, 0], shade(T.tree, 1.18)]]),
    tree2: merge([['cyl', [.32, 1.5, .32], [0, .75, 0], T.trunk], ['rock', [2.3, 2.0, 2.3], [0, 2.3, 0], shade(T.tree, 1.1)], ['rock', [1.4, 1.3, 1.4], [.6, 3.0, .3], shade(T.tree, 1.35)]]),
    swampTree: merge([['tap', [.7, 2.8, .7], [0, 1.4, 0], T.trunk], ['box', [.16, 1.3, .16], [.4, 2.6, 0], T.trunk, [0, 0, -.9]], ['rock', [2.6, .9, 2.6], [0, 3.1, 0], T.tree], ['rock', [1.7, .7, 1.7], [.9, 2.5, .3], shade(T.tree, .85)]]),
    rock: merge([['rock', [1.5, 1.2, 1.4], [0, .4, 0], shade(T.cliff, 1.1)], ['rock', [.8, .6, .8], [.6, .2, .4], T.cliff]]),
    crystal: merge([['cone', [.7, 2.6, .7], [0, 1.2, 0], 0xff9a4a, [.1, 0, .12]], ['cone', [.5, 1.7, .5], [.45, .7, .1], 0xffc070, [0, 0, -.4]], ['cone', [.45, 1.5, .45], [-.4, .6, .2], 0xff7a3a, [.2, 0, .45]]]),
    ruin: merge([['box', [2.02, 2.6, 2.02], [0, 1.1, 0], th === 'swamp' ? 0x66706a : th === 'canyon' ? 0x7a4c3c : 0x958b7a], ['box', [1.3, .5, 2.1], [.3, 2.5, 0], th === 'swamp' ? 0x55605a : 0x847a6a]]),
    rampart: merge([['box', [2, 4.2, 2], [0, 2.1, 0], 0x8c857a], ['box', [.9, .8, 2], [0, 4.6, 0], 0x7c756a]]),
    tuft: merge(th === 'canyon' ? [['rock', [.3, .2, .3], [0, .06, 0], 0x7c4a36]] : [['cone', [.12, .5, .12], [0, .2, 0], shade(T.b, 1.15), [.2, 0, .1]], ['cone', [.1, .42, .1], [.12, .16, .05], T.a, [0, 0, -.35]], ['cone', [.1, .4, .1], [-.1, .16, -.05], shade(T.a, 1.2), [0, 0, .35]]]),
  };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), R = 48; const tufts = [];
  for (const [k, L] of Object.entries(groups)) { // 種類×区画でインスタンス化
    const B = {}; for (const o of L) (B[Math.floor(o[0] / R) + ',' + Math.floor(o[2] / R)] ??= []).push(o);
    for (const list of Object.values(B)) {
      const m = new THREE.InstancedMesh(G[k], MAT.solid, list.length); list.forEach(([x, y, z, s, r, cc], i) => { M.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, r), typeof s === 'number' ? S.set(s, s, s) : S.set(...s)); m.setMatrixAt(i, M); if (cc) m.setColorAt(i, c.set(cc).multiplyScalar(.8 + hash2(x, z, 2) * .4)); });
      m.castShadow = k !== 'tuft'; m.receiveShadow = true; m.computeBoundingSphere(); g.add(m); if (k === 'tuft') tufts.push(m);
    }
  }
  if (water.length) { const G2 = new THREE.BufferGeometry(); G2.setAttribute('position', new THREE.Float32BufferAttribute(water, 3)); G2.computeVertexNormals(); const lava = th === 'canyon'; g.add(new THREE.Mesh(G2, lava ? new THREE.MeshBasicMaterial({ color: 0xff6a20 }) : new THREE.MeshPhongMaterial({ color: T.water, transparent: true, opacity: .78, shininess: 70, specular: 0x99bbcc }))); }
  if (map.floor === 0) town(g, map);
  g.userData.tufts = tufts; return g;
}
function town(g, map) {
  const roofs = [0x9c3f2c, 0x3f6a86, 0x5e7d3a, 0xb0702c, 0x7a4a7e];
  map.def.buildings.forEach(([x, z, w, d], i) => { const m = new THREE.Mesh(merge([['box', [w * 2, 4, d * 2], [0, 2, 0], 0xd9c6a2], ['box', [w * 2 + .1, .3, d * 2 + .1], [0, 2.6, 0], 0x6a4a30], ['box', [.3, 4, .3], [w - .1, 2, d], 0x6a4a30], ['box', [.3, 4, .3], [-w + .1, 2, d], 0x6a4a30], ['box', [w * 2 + 1, .4, d * 1.55], [0, 5.0, d * .56], roofs[i], [.72, 0, 0]], ['box', [w * 2 + 1, .4, d * 1.55], [0, 5.0, -d * .56], shade(roofs[i], .85), [-.72, 0, 0]], ['box', [w * 1.95, 2.2, d * .9], [0, 4.6, 0], 0xcab58e], ['box', [1.5, 2.5, .2], [0, 1.25, z < 0 ? d : -d], 0x4a3020], ['box', [1.1, 1, .2], [w * .55, 2, z < 0 ? d : -d], 0xffd880], ['box', [1.1, 1, .2], [-w * .55, 2, z < 0 ? d : -d], 0xffd880]]), MAT.solid); m.position.set(x, 0, z); m.castShadow = m.receiveShadow = true; g.add(m); });
  const f = new THREE.Mesh(merge([['cyl', [5, .7, 5], [0, .35, 0], 0xa8a090], ['cyl', [4.3, .1, 4.3], [0, .72, 0], 0x3f9ac0], ['tap', [1, 2.2, 1], [0, 1.3, 0], 0xa8a090], ['ball', [1.2, .8, 1.2], [0, 2.6, 0], 0x7fc8e0]]), MAT.solid); f.castShadow = true; g.add(f);
}
