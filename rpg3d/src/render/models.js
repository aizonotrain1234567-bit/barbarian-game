// 手続き生成のキャラクター。骨（パーツ）を持つ Group を返し、animate() が論理状態だけから姿勢を決める。
import * as THREE from 'three';
import { MAT, merge, shade } from './geo.js';
import { SPECIES } from '../data/species.js';

const cache = new Map();
const EYE = 0x16120f;
const weapon = (k, s = 1) => ({
  club: [['tap', [.16, .8, .16], [0, .35, 0], 0x7a5230, [Math.PI, 0, 0]]],
  spear: [['cyl', [.05, 2.1, .05], [0, .35, 0], 0x7a5230], ['cone', [.16, .4, .1], [0, 1.55, 0], 0xcfd6dc]],
  axe: [['cyl', [.07, 1.35, .07], [0, .35, 0], 0x5e4028], ['box', [.5, .42, .06], [.2, .82, 0], 0xb9c2ca], ['box', [.12, .56, .05], [.46, .82, 0], 0xe6ebef]],
  sword: [['box', [.1, 1.15, .035], [0, .72, 0], 0xd9e0e6], ['box', [.38, .07, .09], [0, .14, 0], 0xb08a3e], ['cyl', [.06, .26, .06], [0, 0, 0], 0x4a3020]],
  dagger: [['box', [.08, .5, .03], [0, .33, 0], 0xd9e0e6], ['box', [.2, .05, .07], [0, .07, 0], 0x6b6b6b]],
  staff: [['cyl', [.055, 1.7, .055], [0, .3, 0], 0x8a6a45], ['ball', .26, [0, 1.2, 0], 0x8ff0dc]],
}[k] ?? []).map(([g, sc, p, c, r]) => [g, typeof sc === 'number' ? sc * s : sc.map((v) => v * s), p.map((v) => v * s), c, r]);

// 各パーツ: [名前, 支点, 形の配列, 材質]
function humanoid(o) {
  const c = o.skin, b = o.body ?? shade(c, .7), k = o.bulk ?? 1, P = [];
  P.push(['body', [0, .82, 0], [['tap', [.62 * k, .72, .42 * k], [0, .3, 0], b], ['box', [.56 * k, .12, .4 * k], [0, .02, 0], shade(b, .55)], ...(o.extra ?? [])]]);
  P.push(['head', [0, 1.52, 0], [['ball', [.42, .46, .42], [0, .16, 0], c], ['box', [.07, .07, .04], [.09, .19, .2], EYE], ['box', [.07, .07, .04], [-.09, .19, .2], EYE], ...(o.head ?? [])]]);
  const arm = (s) => ['box', [.17 * k, .62, .18 * k], [0, -.26, 0], o.sleeve ?? c];
  P.push(['armL', [.42 * k, 1.4, 0], [arm(), ...(o.shield ? [['box', [.08, .7, .55], [.12, -.35, .12], shade(b, 1.3)]] : [])]]);
  P.push(['armR', [-.42 * k, 1.4, 0], [arm(), ...weapon(o.weapon, o.ws ?? 1).map(([g, s, p, cc, r]) => [g, s, [p[0], p[2] - .52, p[1] + .05], cc, [(r?.[0] ?? 0) + Math.PI / 2, r?.[1] ?? 0, r?.[2] ?? 0]])]]);
  const leg = [['box', [.21 * k, .8, .24 * k], [0, -.38, 0], o.pants ?? shade(b, .6)], ['box', [.23 * k, .14, .36], [0, -.76, .05], 0x3a2a1c]];
  P.push(['legL', [.17 * k, .82, 0], leg], ['legR', [-.17 * k, .82, 0], leg]);
  if (o.cape) P.push(['cape', [0, 1.45, -.2], [['box', [.66 * k, 1.05, .05], [0, -.5, -.05], o.cape]]]);
  return P;
}
const crown = (y, r, c = 0xf0c040) => [['cyl', [r, .1, r], [0, y, 0], c], ...[0, 1, 2, 3, 4].map((i) => ['cone', [.09, .22, .09], [Math.cos(i * 1.256) * r * .44, y + .12, Math.sin(i * 1.256) * r * .44], c])];

function parts(id, s) {
  const c = s.color, d = shade(c, .62), l = shade(c, 1.35);
  switch (s.shape) {
    case 'blob': return { rig: 'blob', P: [['body', [0, 0, 0], [['half', [1.25, 1.2, 1.25], [0, 0, 0], c], ['ball', .16, [.2, .42, .5], EYE], ['ball', .16, [-.2, .42, .5], EYE], ['ball', [.3, .18, .3], [.18, .5, -.1], l]]]] };
    case 'mushroom': return { rig: 'blob', P: [['body', [0, 0, 0], [['tap', [.7, .9, .7], [0, .42, 0], 0xe8dcc4], ['half', [1.7, 1.2, 1.7], [0, .78, 0], c], ['ball', .3, [.4, 1.12, .3], 0xf4e8ff], ['ball', .24, [-.45, 1.05, .15], 0xf4e8ff], ['ball', .2, [0, 1.3, -.3], 0xf4e8ff], ['ball', .1, [.13, .5, .32], EYE], ['ball', .1, [-.13, .5, .32], EYE]]]] };
    case 'frog': return { rig: 'quad', P: [['body', [0, .42, 0], [['ball', [1.15, .8, 1.2], [0, .08, 0], c], ['ball', [.95, .5, .95], [0, -.08, .1], l]]], ['head', [0, .62, .38], [['ball', [.85, .5, .7], [0, .05, .12], c], ['ball', .24, [.27, .3, .15], 0xf2e27a], ['ball', .24, [-.27, .3, .15], 0xf2e27a], ['ball', .1, [.29, .33, .26], EYE], ['ball', .1, [-.29, .33, .26], EYE]]], ...legs(.48, .3, .42, d, .16)] };
    case 'quad': {
      const H = [['box', [.4, .38, .46], [0, .08, .16], c], ['box', [.24, .2, .3], [0, 0, .46], d], ['cone', [.15, .28, .1], [.14, .36, 0], d], ['cone', [.15, .28, .1], [-.14, .36, 0], d], ['box', [.07, .07, .04], [.13, .15, .39], s.glow ? 0xffd060 : EYE], ['box', [.07, .07, .04], [-.13, .15, .39], s.glow ? 0xffd060 : EYE]];
      if (s.horn) H.push(['cone', [.12, .6, .12], [0, .45, .3], 0xfff4d8, [.5, 0, 0]], ['box', [.1, .5, .08], [.12, .5, -.04], c], ['box', [.1, .5, .08], [-.12, .5, -.04], c]);
      if (s.tusk) H.push(['cone', [.09, .4, .09], [.17, .06, .6], 0xfff4d8, [.9, 0, 0]], ['cone', [.09, .4, .09], [-.17, .06, .6], 0xfff4d8, [.9, 0, 0]]);
      const B = [['box', [.52, .5, 1.05], [0, .05, 0], c], ['box', [.46, .3, .9], [0, -.17, 0], d]];
      if (s.tusk) B.push(['box', [.3, .28, .9], [0, .36, 0], 0x3a2418]);
      if (s.glow) B.push(['box', [.2, .14, .9], [0, .34, 0], 0xff9a30]);
      return { rig: 'quad', P: [['body', [0, .68, 0], B], ['head', [0, .85, .5], H], ['tail', [0, .8, -.5], [['cone', [.16, s.tailLong ? 1.1 : .6, .16], [0, 0, s.tailLong ? -.5 : -.26], d, [-1.5, 0, 0]]]], ...legs(.66, .19, .38, d, .15)] };
    }
    case 'spider': {
      const L = (sx, off) => [0, 1, 2, 3].filter((i) => i % 2 === off).flatMap((i) => { const a = -.7 + i * .47; return [['box', [.85, .09, .09], [sx * (.62 * Math.cos(a)), .22, .62 * Math.sin(a)], d, [0, -a * sx, sx * .55]], ['box', [.09, .75, .09], [sx * 1.02 * Math.cos(a), .06, 1.02 * Math.sin(a)], d, [0, 0, sx * .18]]]; });
      return { rig: 'spider', P: [['body', [0, .55, 0], [['ball', [1.05, .85, 1.2], [0, .12, -.62], c], ['ball', [.62, .5, .66], [0, 0, .15], d], ...[.1, -.1, .22, -.22].map((x, i) => ['ball', .1, [x, .1 + (i > 1 ? .06 : 0), .46], s.boss ? 0xff5070 : 0xd04040]), ['cone', [.1, .3, .1], [.11, -.16, .48], 0xe8dcc8, [2.7, 0, 0]], ['cone', [.1, .3, .1], [-.11, -.16, .48], 0xe8dcc8, [2.7, 0, 0]], ...(s.boss ? [['tap', [.42, .7, .32], [0, .52, .22], 0xe6c8d6], ['ball', [.36, .4, .36], [0, 1.05, .24], 0xf0dbe6], ['ball', [.46, .55, .3], [0, 1.02, .1], 0x2a1626], ...crown(1.28, .32)] : [])]], ['legL', [0, .4, 0], [...L(1, 0), ...L(-1, 1)]], ['legR', [0, .4, 0], [...L(1, 1), ...L(-1, 0)]]] };
    }
    case 'fairy': return { rig: 'fly', P: [['body', [0, 1.3, 0], [['tap', [.4, .7, .4], [0, 0, 0], c, [Math.PI, 0, 0]], ['ball', .52, [0, .5, 0], 0xf6ead8], ['half', [.6, .6, .6], [0, .52, -.02], 0x4aa3d0], ['ball', .09, [.11, .5, .24], EYE], ['ball', .09, [-.11, .5, .24], EYE]]], ...wings([.12, 1.45, -.12], 1.1, 0xdff6ff)] };
    case 'flyer': return { rig: 'fly', P: [['body', [0, 1.35, 0], [['tap', [.46, .8, .36], [0, 0, 0], 0xe8c8b0], ['box', [.4, .5, .34], [0, -.5, 0], c], ['ball', .4, [0, .58, .04], 0xe8c8b0], ['ball', [.5, .5, .46], [0, .66, -.08], d], ['cone', [.1, .2, .1], [0, .54, .26], 0xe0a030, [1.57, 0, 0]], ['cone', [.14, .4, .14], [.12, -.9, .1], 0xe0a030, [Math.PI, 0, 0]], ['cone', [.14, .4, .14], [-.12, -.9, .1], 0xe0a030, [Math.PI, 0, 0]]]], ...wings([.2, 1.6, -.1], 1.9, c)] };
    case 'dragon': {
      const H = [['box', [.4, .34, .62], [0, .1, .2], c], ['box', [.3, .16, .4], [0, -.06, .55], d], ['cone', [.12, .5, .12], [.17, .38, -.12], 0xf0e0c0, [-.7, 0, 0]], ['cone', [.12, .5, .12], [-.17, .38, -.12], 0xf0e0c0, [-.7, 0, 0]], ['box', [.08, .08, .06], [.17, .2, .42], 0xffe060], ['box', [.08, .08, .06], [-.17, .2, .42], 0xffe060], ...(s.boss ? crown(.42, .3) : [])];
      const B = [['ball', [.9, .8, 1.5], [0, 0, 0], c], ['ball', [.7, .5, 1.2], [0, -.18, .05], l], ['tap', [.42, .85, .42], [0, .3, .82], c, [.9, 0, 0]], ...[0, 1, 2].map((i) => ['cone', [.12, .34, .2], [0, .46 - i * .05, .3 - i * .4], s.glow ? 0xff9a30 : d])];
      return { rig: 'fly', P: [['body', [0, 1.1, 0], B], ['head', [0, 1.72, 1.12], H], ['tail', [0, 1.05, -.65], [['cone', [.42, 1.6, .42], [0, 0, -.7], c, [-1.57, 0, 0]], ['cone', [.3, .4, .1], [0, 0, -1.5], 0xf0e0c0, [-1.57, 0, 0]]]], ...legs(.62, .32, .42, d, .22), ...wings([.3, 1.45, .1], 2.1, d)] };
    }
    case 'ghost': return { rig: 'fly', mat: 'ghost', P: [['body', [0, 1.1, 0], [['cone', [1.0, 1.7, .8], [0, -.2, 0], c, [Math.PI, 0, 0]], ['ball', .62, [0, .72, 0], c], ['ball', .16, [.13, .74, .26], 0x101830], ['ball', .16, [-.13, .74, .26], 0x101830]]], ['armL', [.42, 1.5, .1], [['box', [.12, .6, .12], [0, -.2, .2], c, [-.8, 0, 0]]]], ['armR', [-.42, 1.5, .1], [['box', [.12, .6, .12], [0, -.2, .2], c, [-.8, 0, 0]]]]] };
    case 'golem': {
      const x = s.crystal, R = (sc, p, cc = c) => ['rock', sc, p, cc];
      return { rig: 'biped', P: [['body', [0, .82, 0], [R([.95, .95, .72], [0, .32, 0]), R([.7, .4, .55], [0, -.08, 0], d), ...(x ? [['cone', [.2, .6, .2], [.25, .8, -.2], x, [-.5, 0, -.3]], ['cone', [.26, .8, .26], [-.1, .85, -.25], x, [-.4, 0, .2]], ['rock', .22, [0, .36, .34], x]] : [['ball', [.9, .4, .7], [0, .72, -.05], 0x7fa84a], ['ball', [.3, .2, .3], [.3, .5, .2], 0x7fa84a]])]], ['head', [0, 1.45, .12], [R([.44, .42, .42], [0, .12, 0]), ['box', [.08, .06, .05], [.1, .14, .2], x ?? 0xf4e060], ['box', [.08, .06, .05], [-.1, .14, .2], x ?? 0xf4e060], ...(x ? [] : [['cone', [.12, .34, .12], [0, .04, .28], d, [1.9, 0, 0]]])]], ['armL', [.58, 1.4, 0], [R([.34, .6, .34], [0, -.22, 0]), R([.42, .5, .42], [0, -.68, .04], d)]], ['armR', [-.58, 1.4, 0], [R([.34, .6, .34], [0, -.22, 0]), R([.42, .5, .42], [0, -.68, .04], d)]], ['legL', [.24, .78, 0], [R([.36, .84, .4], [0, -.4, 0], d)]], ['legR', [-.24, .78, 0], [R([.36, .84, .4], [0, -.4, 0], d)]]] };
    }
    default: { // biped
      const h = [];
      if (/goblin/.test(id)) h.push(['cone', [.14, .46, .1], [.33, .2, 0], c, [0, 0, -1.4]], ['cone', [.14, .46, .1], [-.33, .2, 0], c, [0, 0, 1.4]], ['cone', [.1, .24, .1], [0, .12, .28], shade(c, .85), [1.6, 0, 0]]);
      if (id === 'kobold') h.push(['box', [.2, .16, .28], [0, .06, .28], shade(c, .8)], ['cone', [.15, .3, .1], [.14, .46, 0], c], ['cone', [.15, .3, .1], [-.14, .46, 0], c]);
      if (id === 'lizardman') h.push(['box', [.26, .16, .4], [0, .06, .3], c], ['cone', [.1, .4, .3], [0, .42, -.1], 0xe07a3a, [-.4, 0, 0]]);
      if (id === 'orcwarrior') h.push(['cone', [.08, .2, .08], [.1, .02, .22], 0xfff0d0], ['cone', [.08, .2, .08], [-.1, .02, .22], 0xfff0d0], ['box', [.12, .3, .4], [0, .42, -.05], 0x2a1a12]);
      if (id === 'darkknight') h.push(['cyl', [.5, .5, .5], [0, .18, 0], 0x23252f], ['box', [.34, .05, .06], [0, .2, .24], 0xff4040], ['cone', [.1, .5, .1], [0, .6, -.08], 0x7a1020]);
      if (s.crown) h.push(...crown(.42, .44));
      return { rig: 'biped', P: [...humanoid({ skin: c, body: id === 'darkknight' ? 0x343848 : /goblin|kobold/.test(id) ? 0x6b4a2e : id === 'orcwarrior' ? 0x4a3428 : 0x7a5a36, sleeve: id === 'darkknight' ? 0x2c2f3e : c, bulk: id === 'orcwarrior' || s.boss ? 1.35 : id === 'darkknight' ? 1.15 : 1, weapon: s.weapon, ws: .9, head: h, cape: s.cape ?? (s.boss ? 0x7a1f2a : null), shield: id === 'darkknight' }), ...(s.tail ? [['tail', [0, .9, -.18], [['cone', [.24, 1.1, .24], [0, 0, -.5], c, [-1.4, 0, 0]]]]] : [])] };
    }
  }
}
const legs = (y, x, z, c, w) => [['legL', [x, y, z], 1], ['legR', [-x, y, z], 1], ['legR2', [x, y, -z], 1], ['legL2', [-x, y, -z], 1]].map(([n, p]) => [n, p, [['box', [w, y, w * 1.1], [0, -y / 2, 0], c]]]);
const wings = (p, s, c) => [['wingL', p, [['wing', [s, 1, s], [0, 0, 0], c]], 'two'], ['wingR', [-p[0], p[1], p[2]], [['wing', [-s, 1, s], [0, 0, 0], c]], 'two']];

function player() {
  const P = humanoid({ skin: 0xc98d62, body: 0x6b3a24, pants: 0x4a3426, bulk: 1.18, weapon: 'axe', ws: 1.05, cape: 0x9c2f22,
    extra: [['ball', [.98, .34, .62], [0, .64, -.04], 0xcdb79a], ['box', [.5, .1, .46], [0, .06, 0], 0xd0a040], ['box', [.12, .74, .47], [.1, .3, 0], 0x3f2416, [0, 0, .5]]],
    head: [['ball', [.5, .44, .48], [0, .28, -.06], 0x3a2015], ['box', [.3, .22, .1], [0, 0, .19], 0x3a2015], ['cone', [.13, .36, .13], [.27, .38, 0], 0xf0e2c4, [0, 0, -.6]], ['cone', [.13, .36, .13], [-.27, .38, 0], 0xf0e2c4, [0, 0, .6]], ['cyl', [.5, .1, .5], [0, .3, 0], 0x8a8f96]] });
  return { rig: 'biped', P };
}
function npc(n) {
  const h = n.hair ?? 0x5a3a22, H = [['ball', [.48, .4, .48], [0, .3, -.05], h]], X = [];
  if (n.id === 'rina') H.push(['box', [.14, .55, .12], [0, .08, -.27], h], ['box', [.44, .06, .44], [0, .3, .02], 0xc03030]);
  if (n.id === 'sia') { H.push(['box', [.46, .6, .16], [0, .05, -.2], h]); X.push(['tap', [.85, .5, .66], [0, -.18, 0], n.color]); }
  if (n.id === 'bold') { H.push(['box', [.32, .26, .12], [0, -.04, .19], h]); X.push(['box', [.9, .22, .5], [0, .62, 0], 0xaab4c0]); }
  if (n.id === 'kai') H.push(['cone', [.6, .5, .6], [0, .36, -.04], 0x2a2c33], ['box', [.34, .12, .1], [0, .02, .2], 0x2a2c33]);
  if (n.id === 'toto') X.push(['box', [.7, .8, .42], [0, .35, -.42], 0x8a6038], ['cyl', [.26, .8, .26], [0, .82, -.42], 0xd0b070, [0, 0, 1.57]]);
  if (n.guard) { H.length = 0; H.push(['half', [.54, .6, .54], [0, .18, 0], 0x8b96a2]); X.push(['box', [.72, .5, .46], [0, .4, 0], 0x8b96a2]); }
  if (['mira', 'elma', 'pia'].includes(n.id)) { X.push(['tap', [.9, .62, .7], [0, -.22, 0], n.color]); H.push(['box', [.46, .5, .14], [0, .08, -.2], h]); }
  if (n.id === 'goln') { H.push(['box', [.36, .34, .12], [0, -.06, .19], h]); X.push(['box', [.5, .8, .05], [0, .1, .24], 0x4a3020]); }
  return { rig: 'biped', P: humanoid({ skin: 0xe2b48c, body: n.color, sleeve: shade(n.color, .85), weapon: n.weaponKind, bulk: n.id === 'bold' || n.id === 'goln' ? 1.25 : .95, ws: .85, head: H, extra: X }) };
}

export function buildView(e) {
  const key = e.kind === 'player' ? 'player' : e.kind === 'npc' ? 'npc:' + e.id : e.species; let T = cache.get(key);
  if (!T) { const d = e.kind === 'player' ? player() : e.kind === 'npc' ? npc(e) : parts(e.species, SPECIES[e.species]); T = { rig: d.rig, mat: d.mat, P: d.P.map(([n, p, prims, mat]) => ({ n, p, g: merge(prims), mat })) }; cache.set(key, T); }
  const root = new THREE.Group(), pose = new THREE.Group(), bones = {}; root.add(pose);
  for (const { n, p, g, mat } of T.P) { const m = new THREE.Mesh(g, e.kind === 'spirit' ? MAT.ghost : MAT[mat ?? T.mat ?? 'solid']); m.position.set(...p); m.castShadow = e.kind !== 'spirit' && T.mat !== 'ghost'; pose.add(m); bones[n] = m; m.userData.p = p; }
  const s = e.kind === 'monster' || e.kind === 'spirit' ? (T.rig === 'biped' ? e.size * 1.0 : T.rig === 'fly' && SPECIES[e.species].shape === 'dragon' ? e.size * .85 : e.size * 1.15) : 1.05;
  root.userData = { rig: T.rig, bones, pose, s, ph: Math.random() * 6, hit: 0 }; root.scale.setScalar(s); return root;
}

/** 論理状態 → 姿勢。ゲームロジックには一切書き込まない */
export function animate(v, e, t, dt) {
  const u = v.userData, b = u.bones, P = u.pose, mv = t - (e.moving ?? -9) < .12, run = mv ? 1 : 0; u.run = (u.run ?? 0) + (run - (u.run ?? 0)) * Math.min(1, dt * 12);
  const f = u.ph += dt * (mv ? 11 / Math.sqrt(u.s) : 2.4), sw = Math.sin(f) * u.run; u.hit = Math.max(0, t - e.hurtAt < .14 ? 1 : u.hit - dt * 9);
  const wind = e.act ? 1 - e.act.t / e.act.T : 0, since = t - (e.atkAt ?? -9), strike = since < .3 ? 1 - since / .3 : 0, idle = Math.sin(t * 2.2 + u.s * 7) * .03;
  P.rotation.set(0, 0, 0); P.position.set(0, 0, 0); P.scale.set(1 + u.hit * .1, 1 - u.hit * .12, 1 + u.hit * .1);
  if (e.dead) { const k = Math.min(1, (t - (e.deadAt ?? t)) * 3); P.rotation.z = k * 1.5; P.position.y = -k * .15; return; }
  if (e.down) { P.rotation.x = -1.5; P.position.y = .25; return; }
  if (e.kind === 'player' && e.roll) { P.rotation.x = (1 - e.roll.t / .28) * 6.28; P.position.y = .45; }
  const k = e.st?.stun ? Math.sin(t * 24) * .05 : 0; P.rotation.z += k;
  if (u.rig === 'biped') {
    const L = u.run * .75; b.legL.rotation.x = Math.sin(f) * L; b.legR.rotation.x = -Math.sin(f) * L; b.armL.rotation.set(-Math.sin(f) * L * .7, 0, .12); b.armR.rotation.set(Math.sin(f) * L * .5 - .15, 0, -.12); b.head.rotation.set(0, idle * 2, 0); b.body.position.y = b.body.userData.p[1] + Math.abs(Math.cos(f)) * u.run * .05 + idle * .3; P.rotation.x += u.run * .1;
    if (e.act) { const h = Math.min(1, wind * 1.4); b.armR.rotation.x = -2.6 * h; b.body.rotation.y = .5 * h; if (['nova', 'leap', 'summon'].includes(e.act.m.kind)) b.armL.rotation.x = -2.6 * h; } else b.body.rotation.y = 0;
    if (strike) { const q = 1 - strike, c = e.combo ?? 0; if (c === 1) { b.armR.rotation.set(-1.4, 1.4 - q * 2.8, 0); b.body.rotation.y = .6 - q * 1.2; } else { b.armR.rotation.x = -2.7 + q * 3.2; b.body.rotation.y = -.4 + q * .6; } P.rotation.x += .16 * strike; }
    if (e.sheathed) { b.armR.rotation.set(.2, 0, -.05); }
    if (b.cape) b.cape.rotation.x = .12 + u.run * .55 + Math.sin(f * .7) * .06;
    const pose = e.pose && e.pose.until > t ? e.pose.act : null;
    if (e.kneel || pose === 'bow') { P.position.y = -.42; b.legL.rotation.x = b.legR.rotation.x = 1.4; P.rotation.x = .35; b.armL.rotation.x = b.armR.rotation.x = -.5; b.head.rotation.x = .5; }
    else if (pose === 'playdead' || pose === 'rest') { P.rotation.x = -1.5; P.position.y = .25; } else if (pose === 'perform' || pose === 'laugh') { P.rotation.y = t * 7; b.armL.rotation.z = 2.4; b.armR.rotation.z = -2.4; P.position.y = Math.abs(Math.sin(t * 8)) * .3; }
    else if (pose === 'menace') { b.armL.rotation.set(-2.6, 0, .5); b.armR.rotation.set(-2.6, 0, -.5); P.rotation.x = -.15; } else if (pose === 'imitate') { P.rotation.x = 1.3; P.position.set(0, .5, 0); } else if (pose) { b.armL.rotation.x = -1.6 + Math.sin(t * 9) * .4; }
  } else if (u.rig === 'quad') {
    const L = .7 * u.run; for (const n of ['legL', 'legL2']) if (b[n]) b[n].rotation.x = Math.sin(f) * L; for (const n of ['legR', 'legR2']) if (b[n]) b[n].rotation.x = -Math.sin(f) * L; P.position.y = Math.abs(Math.sin(f)) * .08 * u.run; if (b.head) b.head.rotation.x = idle * 2 + (e.act ? wind * .5 : 0) - strike * .7; if (b.tail) b.tail.rotation.y = Math.sin(t * (e.leader ? 14 : 3)) * .4;
    if (e.act) P.position.z = -wind * .22; if (e.dash) P.rotation.x = .12; if (strike) P.position.z = strike * .35; if (e.kneel) { P.position.y = -.28; P.rotation.z = 1.2; } if (e.plan?.type === 'take') b.head.rotation.x = .9 + Math.sin(t * 14) * .15; if (e.plan?.type === 'wait') { P.rotation.x = -.35; P.position.y = -.1; }
  } else if (u.rig === 'blob') { const q = Math.sin(t * 4 + u.ph) * .06 + sw * .18 - wind * .3 + strike * .25; P.scale.set(1 - q * .5, 1 + q, 1 - q * .5); P.position.y = Math.max(0, sw) * .25; if (e.kneel) P.scale.set(1.25, .5, 1.25); }
  else if (u.rig === 'spider') { b.legL.rotation.y = sw * .28; b.legR.rotation.y = -sw * .28; b.legL.position.y = .4 + Math.max(0, sw) * .1; b.legR.position.y = .4 + Math.max(0, -sw) * .1; b.body.position.y = .55 + idle + wind * .2; b.body.rotation.x = -wind * .4 + strike * .5; if (e.kneel) P.position.y = -.22; }
  else if (u.rig === 'fly') { P.position.y = (e.kneel ? .05 : .35) + Math.sin(t * 2.6 + u.s * 5) * .13; const a = Math.sin(t * (SPECIES[e.species]?.shape === 'fairy' ? 34 : 9)) * .6; if (b.wingL) { b.wingL.rotation.z = .25 + a; b.wingR.rotation.z = -.25 - a; } P.rotation.x += u.run * .18 - wind * .3 + strike * .35; if (b.tail) b.tail.rotation.y = Math.sin(t * 2) * .3; if (b.head) b.head.rotation.x = -wind * .5 + strike * .6; if (b.armL) { b.armL.rotation.x = -wind * 1.5; b.armR.rotation.x = -wind * 1.5; } }
}
