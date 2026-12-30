// 「誰が誰を敵とみなすか」を一箇所で決める。固定の陣営ではなく、個体ごとの停戦・同盟・敵対と、部族の評判から導く。
import { SPECIES } from '../data/species.js';
import { clamp } from './rng.js';

export const spec = (e) => SPECIES[e.species];
export const isHuman = (e) => e.kind === 'player' || e.kind === 'npc';
export const ownerOf = (w, e) => (e.kind === 'spirit' ? w.get(e.owner) ?? e : e);

export function rel(me, id) {
  return (me.mind.rel[id] ??= { trust: 0, fear: 0, anger: 0, debt: 0 });
}
export function adjust(me, id, d) {
  if (!me.mind || !id || id === me.id) return;
  const r = rel(me, id);
  for (const k in d) r[k] = clamp(r[k] + d[k], k === 'trust' ? -1 : 0, 1);
}
export function stanceOf(w, me, id) {
  const s = me.mind?.stance[id];
  if (!s) return null;
  if (s.until < w.time) { delete me.mind.stance[id]; return null; }
  return s.kind;
}
export function setStance(w, me, id, kind, seconds = 60) {
  if (!me.mind) return;
  if (kind) me.mind.stance[id] = { kind, until: w.time + seconds, since: w.time };
  else delete me.mind.stance[id];
}
export const surrendered = (e) => e.plan?.type === 'surrender';

/** 部族の評判（対プレイヤー）。目撃者が生き延びて噂を広めたときだけ変わる。 */
export const tribeMood = (w, tribe) => (w.tribes[tribe] ??= { trust: 0, fear: 0, anger: 0 });

/** a は b を攻撃対象とみなすか */
export function isHostile(w, a, b) {
  if (a === b || a.dead || b.dead || a.floor !== b.floor) return false;
  if (a.kind === 'spirit' || b.kind === 'spirit') {
    const oa = ownerOf(w, a), ob = ownerOf(w, b);
    if (oa === ob) return false;
    if (a.kind === 'spirit') return b.kind === 'monster' && (isHostile(w, b, oa) || oa.lastFoe === b.id);
    return isHostile(w, a, ob);
  }
  if (a.kind === 'player') return a.foes?.[b.id] > w.time || (!!b.mind && isHostile(w, b, a));
  const s = stanceOf(w, a, b.id);
  if (s) return s === 'enemy';
  const A = a.kind === 'monster', B = b.kind === 'monster';
  if (!A) { // 人間 → モンスター
    if (!B || surrendered(b)) return false;
    if (stanceOf(w, b, w.player.id) === 'ally' && rel(a, w.player.id).trust > -.3) return false;
    return spec(b).stance === 'aggro' || stanceOf(w, b, a.id) === 'enemy' || a.mind.hunt === b.id;
  }
  if (B) return a.hungry && spec(a).eats?.includes(b.species);
  const sp = spec(a);
  if (a.mind.pacified > w.time) return false;
  if (b.kind === 'player') {
    const m = tribeMood(w, sp.tribe);
    if (m.trust > .45 && m.trust > m.anger) return false;
    if (m.anger > .45) return true;
  } else if (stanceOf(w, a, w.player.id) === 'ally') return false;
  return sp.stance === 'aggro';
}
/** 剣を振ったときに当たる相手。味方・停戦中・投降者は「明示的に狙った」場合だけ。 */
export function canStrike(w, p, e) {
  if (e === p || e.dead || e.down) return false;
  if (e.kind === 'spirit') return false;
  const foe = p.foes?.[e.id] > w.time;
  if (e.kind === 'npc') return foe || stanceOf(w, e, p.id) === 'enemy';
  const s = stanceOf(w, e, p.id);
  if (s === 'ally') return foe;
  if (s === 'truce' || surrendered(e)) return foe || p.lock === e.id;
  return true;
}
