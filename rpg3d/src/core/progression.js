import { HOUR, SPEC, TUNING } from './config.js';
import { RESONANCE, SPECIES } from '../data/species.js';

// ───── 能力計算 ─────
export function resonanceOf(souls) {
  const count = {};
  for (const s of souls) for (const t of SPECIES[s.species].soul.tags) count[t] = (count[t] ?? 0) + 1;
  return Object.entries(count).map(([tag, n]) => {
    const lv = n >= 3 ? 3 : n >= 2 ? 2 : 0;
    return { tag, n, lv, bonus: lv ? RESONANCE[tag][lv] : null, text: RESONANCE[tag].text };
  }).sort((a, b) => b.n - a.n);
}
export const PCT_KEYS = ['atk', 'spd', 'def']; // 共鳴側では割合
export function derive(p) {
  const B = TUNING.PLAYER, L = p.level - 1, f = p.maxHp ? p.hp / p.maxHp : 1;
  const flat = { hp: 0, atk: 0, def: 0, spd: 0, crit: 0, leech: 0, cdr: 0, regen: 0, gold: 0 };
  for (const s of p.souls) for (const [k, v] of Object.entries(SPECIES[s.species].soul.stats)) flat[k] += v;
  const r = {};
  for (const x of resonanceOf(p.souls)) if (x.bonus) for (const [k, v] of Object.entries(x.bonus)) r[k] = (r[k] ?? 0) + v;
  p.maxHp = Math.round((B.hp + B.hpPerLv * L + p.armor * 18 + flat.hp) * (1 + (r.hpPct ?? 0)));
  p.atk = (B.atk + B.atkPerLv * L + p.weapon * 4.5 + flat.atk) * (1 + (r.atk ?? 0));
  p.def = (B.def + B.defPerLv * L + p.armor * 3 + flat.def) * (1 + (r.def ?? 0));
  p.spd = Math.min(10, (B.spd + flat.spd) * (1 + (r.spd ?? 0)));
  p.crit = B.crit + flat.crit + (r.crit ?? 0);
  p.mods = { leech: flat.leech + (r.leech ?? 0), cdr: Math.min(.6, flat.cdr + (r.cdr ?? 0)), regen: flat.regen + (r.regen ?? 0), gold: flat.gold,
    basic: r.basic ?? 0, skill: r.skill ?? 0, dot: r.dot ?? 0, critDmg: r.critDmg ?? 0, allyAtk: r.allyAtk ?? 0, dodge: Math.min(.7, r.dodge ?? 0) };
  p.hp = Math.min(p.maxHp, Math.max(p.dead ? 0 : 1, f * p.maxHp));
  // スキル：同種の魂を複数持つと威力が上がる
  const seen = {};
  for (const s of p.souls) (seen[s.species] ??= { species: s.species, n: 0, ...SPECIES[s.species].soul.skill }).n++;
  const old = Object.fromEntries((p.skills ?? []).map((s) => [s.id, s.ready]));
  p.skills = Object.values(seen).map((s) => ({ ...s, power: 1 + (s.n - 1) * .5, ready: old[s.id] ?? 0 }));
}

// ───── EXP ─────
export function gainExp(w, amount, why) {
  const p = w.player;
  p.exp += amount; p.totalExp += amount;
  w.fx({ type: 'exp', v: amount, why });
  w.log(`EXP +${amount}（${why}）`, 'good');
  while (p.exp >= SPEC.expToNext(p.level)) {
    p.exp -= SPEC.expToNext(p.level);
    p.level++;
    derive(p); p.hp = p.maxHp;
    w.fx({ type: 'levelup', id: p.id, level: p.level });
    w.log(`レベル${p.level}になった！　魂の保有上限が${SPEC.soulCap(p.level)}に増えた`, 'great');
    absorbPending(w);
  }
}

/** 貢献度の割合。環境や同士討ちの分も分母に含める。 */
export function contributionShare(m, id) {
  let total = 0;
  for (const v of Object.values(m.contrib)) total += v;
  return total > 0 ? (m.contrib[id] ?? 0) / Math.max(total, m.maxHp * .5) : 0;
}
export const soulChance = (kills, boss) => Math.min(TUNING.SOUL_CAP * (boss ? 3 : 1), (TUNING.SOUL_BASE + TUNING.SOUL_PER_KILL * Math.max(0, kills - 1)) * (boss ? TUNING.SOUL_BOSS_MULT : 1));

/** 討伐確定時の報酬判定（EXP・図鑑・金・魂） */
export function rewardKill(w, m) {
  const sp = SPECIES[m.species], p = w.player, share = contributionShare(m, p.id);
  const ok = share >= TUNING.CONTRIB_THRESHOLD;
  const b = (p.bestiary[m.species] ??= { kills: 0, first: false, seen: true });
  if (ok) {
    b.kills++; b.learn = 0;
    if (!b.first) { b.first = true; gainExp(w, SPEC.speciesExp(sp.grade, sp.boss), `${sp.name} 初討伐`); }
    const gold = Math.round(w.rng.range(sp.gold[0], sp.gold[1]) * (1 + (p.mods.gold ?? 0)) * Math.min(1, share + .3));
    p.gold += gold; w.fx({ type: 'gold', v: gold, x: m.x, z: m.z });
    if (w.rng() < (sp.food ? .16 : 0)) { p.items.meat++; w.log('干し肉を手に入れた', 'item'); }
    else if (w.rng() < .05) { p.items.potion++; w.log('回復薬を手に入れた', 'item'); }
    if (w.rng() < soulChance(b.kills, sp.boss)) dropSoul(w, m.species);
  } else if (share > 0) w.log(`貢献度 ${Math.round(share * 100)}%（${TUNING.CONTRIB_THRESHOLD * 100}%未満のためEXP・魂の対象外）`, 'warn');
  for (const n of w.npcs) if (n.floor === m.floor && contributionShare(m, n.id) >= TUNING.CONTRIB_THRESHOLD) { n.gold += Math.round(sp.gold[0] * .5); n.kills = (n.kills ?? 0) + 1; }
  return { share, ok };
}

// ───── 魂 ─────
export function dropSoul(w, species) {
  const p = w.player, s = { uid: w.nid('soul'), species, at: w.time };
  w.fx({ type: 'soul', species });
  w.log(`${SPECIES[species].soul.name}が落ちた！`, 'great');
  p.soulsFound = (p.soulsFound ?? 0) + 1;
  if (p.souls.length < SPEC.soulCap(p.level)) { p.souls.push(s); derive(p); }
  else { p.pending.push({ ...s, until: w.time + TUNING.SOUL_PENDING_HOURS * HOUR() }); w.log('魂の保有上限です。「魂」画面で入れ替えるか選んでください', 'warn'); }
  return s;
}
function absorbPending(w) {
  const p = w.player;
  while (p.pending.length && p.souls.length < SPEC.soulCap(p.level)) { const { until, ...s } = p.pending.shift(); p.souls.push(s); }
  derive(p);
}
/** 保留中の魂を取り込み、保有中の1つを手放す（手放した魂は消える） */
export function swapSoul(w, pendingUid, releaseUid) {
  const p = w.player, i = p.pending.findIndex((s) => s.uid === pendingUid);
  if (i < 0) return false;
  const full = p.souls.length >= SPEC.soulCap(p.level), j = p.souls.findIndex((s) => s.uid === releaseUid);
  if (full && j < 0) return false;
  const [{ until, ...s }] = p.pending.splice(i, 1);
  if (full) p.souls.splice(j, 1, s); else p.souls.push(s);
  derive(p);
  return true;
}
export function releaseSoul(w, uid) {
  const p = w.player, i = p.souls.findIndex((s) => s.uid === uid);
  if (i < 0) return false;
  p.souls.splice(i, 1); absorbPending(w); return true;
}
export function tickPending(w) {
  const p = w.player, n = p.pending.length;
  p.pending = p.pending.filter((s) => s.until > w.time);
  if (p.pending.length < n) w.log('保留していた魂が消えてしまった…', 'warn');
}
