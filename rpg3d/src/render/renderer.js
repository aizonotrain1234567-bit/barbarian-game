// 世界の状態を読むだけの描画層。World への書き込みは行わない。
import * as THREE from 'three';
import { animate, buildView } from './models.js';
import { buildTerrain, THEMES } from './terrain.js';
import { RIGS } from './cameras.js';
import { MAT, merge } from './geo.js';
import { SPECIES } from '../data/species.js';
import { isHostile, stanceOf } from '../core/relations.js';
import { gateClosed, sealsDone, sealsNeeded } from '../core/season.js';
import { hash2, lerp } from '../core/rng.js';

export const QUALITY = { low: { px: .8, shadow: 0, view: 45, tuft: false }, mid: { px: 1.25, shadow: 1024, view: 62, tuft: true }, high: { px: 2, shadow: 2048, view: 80, tuft: true } };
const C = { hostile: 0xff4a30, ally: 0x58d68d, neutral: 0xf0d070 };

export class Renderer {
  constructor(canvas) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(58, 1, .1, 260); this.sun = new THREE.DirectionalLight(0xffffff, 2.6); this.hemi = new THREE.HemisphereLight(0xffffff, 0x554433, 1.4); this.scene.add(this.sun, this.sun.target, this.hemi); this.scene.fog = new THREE.Fog(0xffffff, 40, 120);
    const s = this.sun.shadow.camera; s.left = s.bottom = -34; s.right = s.top = 34; s.near = 1; s.far = 130; this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .05;
    this.lamp = new THREE.PointLight(0xffb060, 0, 16, 1.6); this.scene.add(this.lamp);
    this.views = new Map(); this.rigs = RIGS.map((R) => new R()); this.rig = this.rigs[0]; this.fx = []; this.props = new THREE.Group(); this.scene.add(this.props); this.shake = 0; this.pool = {}; this.v = new THREE.Vector3(); this.setQuality('mid'); this.#shared();
  }
  setQuality(q) { this.q = QUALITY[q] ?? QUALITY.mid; this.gl.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, this.q.px)); this.gl.shadowMap.enabled = !!this.q.shadow; this.sun.castShadow = !!this.q.shadow; if (this.q.shadow) { this.sun.shadow.mapSize.set(this.q.shadow, this.q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } for (const t of this.terrain?.userData.tufts ?? []) t.visible = this.q.tuft; for (const m of Object.values(MAT)) m.needsUpdate = true; }
  resize(w, h) { this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.w = w; this.h = h; this.cam.updateProjectionMatrix(); }
  nextRig() { const i = (this.rigs.indexOf(this.rig) + 1) % this.rigs.length; return this.setRig(this.rigs[i].id); }
  setRig(id) { const r = this.rigs.find((r) => r.id === id) ?? this.rigs[0]; r.yaw = this.rig.yaw; r.ready = false; this.rig = r; return r.label; }

  #shared() {
    const mb = (c, o = .5) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
    this.G = { ring: new THREE.RingGeometry(.86, 1, 40).rotateX(-Math.PI / 2), disc: new THREE.CircleGeometry(1, 36).rotateX(-Math.PI / 2), ball: new THREE.SphereGeometry(1, 8, 6), bit: new THREE.OctahedronGeometry(.09), orb: new THREE.IcosahedronGeometry(.13, 1), line: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, .5), quad: new THREE.PlaneGeometry(1, 1) }; this.sector = {};
    this.M = { warn: mb(0xff3a20, .3), warnRing: mb(0xff5a30, .85), lock: mb(0xffe08a, .9), poison: mb(0x9a4fd0, .34), burn: mb(0xff7a20, .4), mist: mb(0xcfe8ff, .35), slash: mb(0xfff2d0, .7), fire: mb(0xff8a30, .7), hostile: mb(C.hostile, .55), ally: mb(C.ally, .75), neutral: mb(C.neutral, .4), stun: mb(0xffe060, .5), heal: mb(0x7dffa0, .5), buff: mb(0xffc040, .5), shield: mb(0x80c8ff, .35) };
    this.lockRing = new THREE.Mesh(this.G.ring, this.M.lock); this.lockRing.visible = false; this.scene.add(this.lockRing);
  }
  #sector(arc) { const k = arc.toFixed(1); return (this.sector[k] ??= new THREE.CircleGeometry(1, 20, Math.PI / 2 - arc / 2, arc).rotateX(Math.PI / 2)); }

  loadFloor(w) {
    if (this.terrain) { this.scene.remove(this.terrain); this.terrain.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); }
    for (const v of this.views.values()) this.scene.remove(v); this.views.clear(); for (const f of this.fx) this.scene.remove(f.m); this.fx = [];
    for (const k in this.pool) { for (const m of this.pool[k]) this.scene.remove(m); this.pool[k] = []; }
    this.map = w.map; this.T = THEMES[w.map.def.theme]; this.terrain = buildTerrain(w.map); this.scene.add(this.terrain); for (const t of this.terrain.userData.tufts) t.visible = this.q.tuft;
    this.scene.fog.near = this.T.fog[0]; this.scene.fog.far = this.T.fog[1]; this.cam.far = this.T.fog[1] + 20; this.#poiProps(w); for (const r of this.rigs) { r.ready = false; r.yaw = w.player.yaw; }
  }
  #poiProps(w) {
    this.props.clear(); this.poiMesh = {}; this.chestMesh = {}; const add = (prims, x, z, mat = MAT.solid) => { const m = new THREE.Mesh(merge(prims), mat); m.position.set(x, this.map.heightAt(x, z), z); m.castShadow = true; this.props.add(m); return m; };
    for (const p of this.map.pois) {
      if (p.kind === 'seal') { const g = new THREE.Group(); g.add(add([['tap', [1.9, .5, 1.9], [0, .2, 0], 0x6f6a62], ['box', [.95, 3.4, .55], [0, 2, 0], 0x89837a, [0, .3, 0]], ['cone', [1, .7, .7], [0, 3.95, 0], 0x89837a, [0, .3, 0]]], p.x, p.z)); const r = add([['tor', [.75, .75, .75], [0, 2.4, 0], 0xffffff, [0, .3, 0]], ['rock', .34, [0, 2.4, 0], 0xffffff], ['tor', [3.4, 3.4, 1], [0, .28, 0], 0xffffff, [1.57, 0, 0]]], p.x, p.z, new THREE.MeshBasicMaterial({ color: 0x55606a })); r.castShadow = false; this.poiMesh[p.id] = r; }
      if (p.kind === 'portal' || p.kind === 'gate' || (p.kind === 'entry')) {
        const big = p.kind === 'entry' ? .72 : 1, z = p.z; const a = add([['box', [1, 5.2, 1.1], [-2.5, 2.4, 0], 0x5d5a60], ['box', [1, 5.2, 1.1], [2.5, 2.4, 0], 0x5d5a60], ['box', [6.6, .9, 1.3], [0, 5.3, 0], 0x6c6870], ['cone', [.7, 1.4, .7], [-2.5, 6.3, 0], 0x7a7680], ['cone', [.7, 1.4, .7], [2.5, 6.3, 0], 0x7a7680], ['cyl', [7, .3, 5], [0, .05, 0], 0x4d4a50]], p.x, z); a.scale.setScalar(big);
        const d = new THREE.Mesh(new THREE.PlaneGeometry(4, 4.6), new THREE.MeshBasicMaterial({ color: 0x223040, transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false })); d.position.set(p.x, this.map.heightAt(p.x, z) + 2.5 * big, z); d.scale.setScalar(big); this.props.add(d); this.poiMesh[p.id] = d; }
      if (p.kind === 'camp') { add([['cyl', [.22, 1.3, .22], [0, .12, 0], 0x5a3a22, [1.57, 0, .4]], ['cyl', [.22, 1.3, .22], [0, .16, 0], 0x5a3a22, [1.57, 0, 1.7]], ...[0, 1, 2, 3, 4, 5, 6].map((i) => ['rock', .4, [Math.cos(i * .9) * 1, .1, Math.sin(i * .9) * 1], 0x77706a]), ['box', [1.1, .5, .5], [2.2, .55, -1], 0x55585e], ['box', [.5, .6, .4], [2.2, .2, -1], 0x3d3f44], ['cone', [3.4, 2.6, 3.4], [-3.6, 1.2, -2.6], 0xb09468], ['box', [2, .3, .5], [-1.2, .2, 2.4], 0x6a4a30]], p.x, p.z); const f = add([['cone', [.7, 1.4, .7], [0, .7, 0], 0xff8a2a], ['cone', [.4, .9, .4], [.12, .6, .1], 0xffe070]], p.x, p.z, MAT.glow); f.castShadow = false; this.poiMesh[p.id] = f; }
    }
    for (const c of this.map.chests) this.chestMesh[c.id] = add([['box', [1.1, .55, .7], [0, .3, 0], 0x7a4a26], ['box', [1.14, .3, .74], [0, .68, 0], 0x92582c], ['box', [.16, .3, .78], [0, .55, 0], 0xe0b040], ['box', [1.16, .08, .76], [0, .54, 0], 0xc09030]], c.x, c.z);
  }

  /** 出来事 → 一時的な演出 */
  consume(ev, w) {
    const e = ev.id && w.get(ev.id), y = (x, z) => this.map.heightAt(x, z); const ring = (x, z, r, mat, t = .4) => this.#fx(new THREE.Mesh(this.G.disc, this.M[mat]), x, y(x, z) + .15, z, t, (m, k) => { m.scale.setScalar(r * (.25 + .75 * Math.sqrt(k))); m.material.opacity = m.userData.o * (1 - k); });
    switch (ev.type) {
      case 'hit': if (e) { this.#sparks(e, ev.dot ? 2 : ev.crit ? 9 : 5, ev.crit ? 0xffe060 : e.kind === 'player' ? 0xff5040 : 0xffd0a0); if (e.kind === 'player' && !ev.dot) this.shake = Math.min(.5, this.shake + .16 + ev.v / e.maxHp); else if (ev.crit) this.shake = Math.max(this.shake, .14); } break;
      case 'slash': { const m = new THREE.Mesh(this.#sector(Math.min(6.2, ev.arc)), ev.fire ? this.M.fire : this.M.slash); m.rotation.y = ev.yaw; this.#fx(m, ev.x, y(ev.x, ev.z) + (ev.fire ? .7 : 1), ev.z, .2, (m, k) => { m.scale.setScalar(ev.range * (.6 + .4 * k)); m.material.opacity = m.userData.o * (1 - k); }); break; }
      case 'nova': ring(ev.x, ev.z, ev.r, this.M[ev.kind] ? ev.kind : 'slash', .5); break;
      case 'aura': case 'levelup': if (e) { ring(e.x, e.z, 2.4, ev.kind ?? 'buff', .8); this.#sparks(e, 14, ev.kind === 'heal' ? 0x80ffa0 : 0xffd060, 1); } break;
      case 'shout': if (e) { ring(e.x, e.z, 10, 'slash', .5); this.shake = .2; } break;
      case 'death': this.#sparks({ x: ev.x, z: ev.z, size: ev.boss ? 3 : 1 }, ev.boss ? 50 : 14, 0xd8c8b0, 1); if (ev.boss) this.shake = .7; break;
      case 'portalOpen': case 'seal': { const p = this.map.poi[ev.id ?? 'portal']; if (p && ev.floor === w.player.floor) { ring(p.x, p.z, 14, 'shield', 1.4); this.shake = .3; } break; }
      case 'soul': this.#sparks(w.player, 40, SPECIES[ev.species].color, 1); ring(w.player.x, w.player.z, 5, 'shield', 1.2); break;
    }
  }
  #fx(m, x, y, z, life, fn) { m.material = m.material.clone(); m.userData.o = m.material.opacity; m.position.set(x, y, z); this.scene.add(m); this.fx.push({ m, t: 0, life, fn, own: true }); fn(m, 0); if (this.fx.length > 90) { const f = this.fx.shift(); this.scene.remove(f.m); if (f.own) f.m.material.dispose(); } }
  #sparks(e, n, color, up = 0) {
    const mat = (this.sparkMat ??= {})[color] ??= new THREE.MeshBasicMaterial({ color }), y0 = this.map.heightAt(e.x, e.z) + (e.size ?? 1) * .9;
    const im = new THREE.InstancedMesh(this.G.bit, mat, n), P = Array.from({ length: n }, () => { const a = Math.random() * 6.28, s = 1.5 + Math.random() * 3.5; return [0, 0, 0, Math.cos(a) * s, 1.5 + Math.random() * 4 + up * 2, Math.sin(a) * s]; }), M = new THREE.Matrix4(); im.frustumCulled = false; im.position.set(e.x, y0, e.z); this.scene.add(im);
    let last = 0; this.fx.push({ m: im, t: 0, life: up ? .9 : .5, own: false, fn: (m, k) => { const d = (k - last) * (up ? .9 : .5); last = k; for (let i = 0; i < n; i++) { const p = P[i]; p[0] += p[3] * d; p[1] += p[4] * d; p[2] += p[5] * d; p[4] -= 11 * d; const s = 1 - k; M.makeScale(s, s, s).setPosition(p[0], p[1], p[2]); m.setMatrixAt(i, M); } m.instanceMatrix.needsUpdate = true; } });
  }
  #take(k, make) { const P = this.pool[k] ??= []; P.n = (P.n ?? 0) + 1; if (!P[P.n - 1]) { P[P.n - 1] = make(); this.scene.add(P[P.n - 1]); } const m = P[P.n - 1]; m.visible = true; return m; }

  render(w, alpha, dt, inp) {
    const p = w.player, t = w.time, H = (x, z) => this.map.heightAt(x, z); for (const k in this.pool) this.pool[k].n = 0;
    const seen = new Set(), V2 = this.q.view ** 2;
    for (const e of w.ents) {
      const x = lerp(e.px ?? e.x, e.x, alpha), z = lerp(e.pz ?? e.z, e.z, alpha); if ((x - p.x) ** 2 + (z - p.z) ** 2 > V2) continue;
      seen.add(e.id); let v = this.views.get(e.id); if (!v) { v = buildView(e); v.rotation.y = e.yaw; this.views.set(e.id, v); this.scene.add(v); }
      const gy = H(x, z); v.position.set(x, gy + lerp(e.py ?? 0, e.y ?? 0, alpha), z); const dy = Math.atan2(Math.sin(e.yaw - v.rotation.y), Math.cos(e.yaw - v.rotation.y)); v.rotation.y += dy * Math.min(1, dt * 16); v.visible = !(e.hide > t && e.kind !== 'player'); animate(v, e, t, dt);
      if (e.dead) continue;
      if (e.act) this.#telegraph(w, e, x, gy, z);
      // 足元の色で関係が分かる：赤=敵対 緑=同行 黄=停戦・中立（人物は交戦時のみ）
      if (e !== p && (x - p.x) ** 2 + (z - p.z) ** 2 < 900) { const st = stanceOf(w, e, p.id), k = e.kind === 'spirit' || st === 'ally' ? 'ally' : isHostile(w, e, p) ? 'hostile' : e.kind === 'monster' ? 'neutral' : null; if (k) { const m = this.#take('ring' + k, () => new THREE.Mesh(this.G.ring, this.M[k])); m.position.set(x, gy + .08, z); m.scale.setScalar(e.r + .25); } }
      if (e.shield) { const m = this.#take('sh', () => new THREE.Mesh(this.G.ball, this.M.shield)); m.position.set(x, gy + 1, z); m.scale.setScalar(1.2 * (e.size ?? 1)); }
      for (const k of ['stun', 'poison', 'burn']) if (e.st[k]) for (let i = 0; i < 3; i++) { const m = this.#take('st' + k, () => new THREE.Mesh(this.G.bit, this.M[k])); const a = t * 4 + i * 2.1; m.position.set(x + Math.cos(a) * .4, gy + (k === 'stun' ? 2.1 * (e.size ?? 1) : .5 + ((t * 1.4 + i * .33) % 1) * 1.5), z + Math.sin(a) * .4); m.scale.setScalar(1.6); }
    }
    for (const [id, v] of this.views) if (!seen.has(id)) { this.scene.remove(v); this.views.delete(id); }
    // 保有する魂が、ビルドの色で周囲を漂う
    p.souls.forEach((s, i) => { const m = this.#take('soul' + s.species, () => new THREE.Mesh(this.G.orb, new THREE.MeshBasicMaterial({ color: SPECIES[s.species].color }))), a = t * 1.3 + i / p.souls.length * 6.28; m.position.set(p.x + Math.cos(a) * .95, H(p.x, p.z) + 1.7 + Math.sin(t * 2 + i) * .2, p.z + Math.sin(a) * .95); });
    for (const q of w.projs) { const src = w.get(q.src), c = src?.kind === 'player' || src?.kind === 'spirit' ? 'buff' : src?.kind === 'npc' ? 'heal' : q.fx.status?.type === 'poison' ? 'poison' : 'fire'; const m = this.#take('pj' + c, () => new THREE.Mesh(this.G.ball, this.M[c])); m.position.set(q.x, H(q.x, q.z) + 1, q.z); m.rotation.y = q.yaw; m.scale.set(q.r * .8, q.r * .5, q.r * 1.5); }
    for (const z of w.zones) { const k = this.M[z.kind] ? z.kind : 'burn', m = this.#take('zn' + k, () => new THREE.Mesh(this.G.disc, this.M[k])); m.position.set(z.x, H(z.x, z.z) + .12, z.z); m.scale.setScalar(z.r * (.97 + Math.sin(t * 6) * .03)); }
    for (const d of w.drops) { const m = this.#take('dr' + d.item, () => new THREE.Mesh(merge(d.item === 'meat' ? [['ball', [.5, .35, .4], [0, .25, 0], 0xb5533a], ['cyl', [.1, .5, .1], [.3, .25, 0], 0xf0e6d0, [0, 0, 1.4]]] : [['cyl', [.25, .4, .25], [0, .25, 0], 0xd04060], ['cyl', [.12, .2, .12], [0, .5, 0], 0xe8e0d0]]), MAT.solid)); m.position.set(d.x, H(d.x, d.z) + .1 + Math.sin(t * 3) * .05, d.z); m.rotation.y = t; }
    for (const k in this.pool) for (let i = this.pool[k].n; i < this.pool[k].length; i++) this.pool[k][i].visible = false;
    const L = p.lock && w.get(p.lock); this.lockRing.visible = !!L && !L.dead; if (this.lockRing.visible) { this.lockRing.position.set(L.x, H(L.x, L.z) + .14, L.z); this.lockRing.scale.setScalar(L.r + .6 + Math.sin(t * 5) * .06); }
    this.fx = this.fx.filter((f) => { f.t += dt; if (f.t >= f.life) { this.scene.remove(f.m); if (f.own) f.m.material.dispose(); else f.m.dispose?.(); return false; } f.fn(f.m, f.t / f.life); return true; });
    this.#world(w, dt); this.#camera(w, alpha, dt, inp); this.gl.render(this.scene, this.cam);
  }
  #telegraph(w, e, x, y, z) {
    const a = e.act, m = a.m, k = 1 - a.t / a.T; let g, sx = 1, sz = 1, yaw = a.yaw, px = x, pz = z, key;
    if (m.kind === 'melee' || m.kind === 'cone') { g = this.#sector(m.arc); sx = sz = m.range; key = 'tsec' + m.arc.toFixed(1); } else if (m.kind === 'nova' || (m.kind === 'zone' && m.at !== 'target')) { g = this.G.disc; sx = sz = m.radius; key = 'tdisc'; } else if (m.kind === 'zone') { const q = w.get(a.target); g = this.G.disc; sx = sz = m.radius; key = 'tdisc'; if (q) { px = q.x; pz = q.z; } } else if (m.kind === 'leap') { const d = Math.min(a.dist, m.range); g = this.G.disc; sx = sz = m.radius; key = 'tdisc'; px = x + Math.sin(yaw) * d; pz = z + Math.cos(yaw) * d; } else if (['charge', 'proj', 'pull'].includes(m.kind)) { g = this.G.line; sx = m.kind === 'charge' ? e.r * 2 + 1 : m.count > 1 ? 2 : .7; sz = m.dist ?? m.range; key = 'tline'; if (m.count > 6) { g = this.G.disc; sx = sz = m.range * .5; key = 'tdisc'; } } else return;
    if (e.kind === 'npc' && !isHostile(w, e, w.player)) return;
    const q = this.#take(key, () => new THREE.Mesh(g, this.M.warn)); q.position.set(px, y + .1, pz); q.rotation.y = yaw; q.scale.set(sx, 1, sz); const f = this.#take(key + 'f', () => new THREE.Mesh(g, this.M.warn)); f.position.set(px, y + .13, pz); f.rotation.y = yaw; f.scale.set(sx * (key === 'tline' ? 1 : k), 1, sz * k);
  }
  #world(w, dt) {
    const F = w.floors[w.player.floor], t = w.time, p = w.player, dd = w.days % 1, k = dd < .55 ? 1 : dd < .66 ? 1 - (dd - .55) / .11 * .5 : dd < .93 ? .5 : .5 + (dd - .93) / .07 * .5; // 1日の約6割は昼。夜も足元は読める明るさ
    const sky = this.sky ??= new THREE.Color(); sky.set(this.T.sky).multiplyScalar(.12 + .88 * k); if (k < .7) sky.lerp(this.night ??= new THREE.Color(0x101a38), (1 - k) * .55); this.scene.background = sky; this.scene.fog.color.copy(sky);
    this.sun.color.set(this.T.sun); this.sun.intensity = 2.9 * k; this.hemi.intensity = (.95 + .75 * k) * this.T.amb; this.hemi.color.set(k < .6 ? 0x8fa4d8 : 0xffffff); this.hemi.groundColor.set(this.T.a); const a = .7 + dd * .8; this.sun.position.set(p.x + Math.cos(a) * 34, 46, p.z + Math.sin(a) * 30); this.sun.target.position.set(p.x, 0, p.z);
    let best = null, bd = 900; for (const q of this.map.pois) { const m = this.poiMesh[q.id]; if (!m) continue;
      if (q.kind === 'seal') { const on = F?.seals[q.id], ch = w.channel?.id === q.id; m.material.color.set(on ? 0x7ff0ff : ch ? 0xffe090 : 0x59626c); }
      else if (q.kind === 'camp') { m.scale.set(1, .85 + Math.sin(t * 13) * .12 + Math.sin(t * 7.3) * .1, 1); m.rotation.y = t * 2; const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < bd) { bd = d; best = q; } }
      else { const open = q.kind === 'gate' ? !gateClosed(w) : q.kind === 'entry' ? w.player.floor > w.startFloor && !w.floors[w.player.floor - 1].closed : F?.portal, ready = q.kind === 'portal' && F && sealsDone(w, p.floor) >= sealsNeeded(w, p.floor); m.material.color.set(open ? 0x66c8ff : ready ? 0xffc060 : 0x1c2430); m.material.opacity = open ? .72 + Math.sin(t * 3) * .14 : ready ? .5 + Math.sin(t * 5) * .2 : .5; } }
    if (best) { this.lamp.position.set(best.x, this.map.heightAt(best.x, best.z) + 1.7, best.z); this.lamp.intensity = 26 + Math.sin(t * 11) * 4; } else this.lamp.intensity = 0;
    if (F) for (const c of this.map.chests) { const m = this.chestMesh[c.id]; if (m) m.visible = !F.chests[c.id]; }
  }
  #camera(w, al, dt, inp) {
    const p = w.player, x = lerp(p.px ?? p.x, p.x, al), z = lerp(p.pz ?? p.z, p.z, al); this.cam.fov = this.rig.fov + (this.w < this.h ? 10 : 0); const f = { x, z, y: this.map.heightAt(x, z), yaw: p.yaw, moving: w.time - (p.moving ?? -9) < .1, zoom: this.w < this.h ? 1.15 : 1 };
    this.rig.update(dt, this.cam, f, inp, this.map); const gy = this.map.heightAt(this.cam.position.x, this.cam.position.z) + .6; if (this.cam.position.y < gy) this.cam.position.y = gy;
    if (this.shake > .01 && !inp.calm) { this.cam.position.x += (Math.random() - .5) * this.shake * .5; this.cam.position.y += (Math.random() - .5) * this.shake * .5; } this.shake *= Math.pow(.004, dt); this.cam.updateProjectionMatrix();
  }
  /** UI用：世界座標 → 画面座標 */
  project(x, y, z, out) { this.v.set(x, this.map.heightAt(x, z) + y, z).project(this.cam); out.x = (this.v.x * .5 + .5) * this.w; out.y = (-this.v.y * .5 + .5) * this.h; out.ok = this.v.z < 1 && out.x > -60 && out.x < this.w + 60 && out.y > -40 && out.y < this.h + 40; return out; }
  get yaw() { return this.rig.yaw; }
  get info() { return this.gl.info.render; }
}
