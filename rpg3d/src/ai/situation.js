// 状況の言語化。内蔵エンジンにも外部の生成AIにも同じ JSON を渡す。
import { clamp, dist } from '../core/rng.js';
import { isHostile, isHuman, rel, spec, stanceOf, surrendered } from '../core/relations.js';
import { isKin } from './mind.js';
import { floorClosed } from '../core/season.js';

const r2 = (v) => Math.round(v * 100) / 100;
const strength = (e) => Math.sqrt(Math.max(1, e.atk * (e.boss ? 1.5 : 1) * e.hp));
const fleeing = (e) => e.plan?.type === 'flee' || (e.kind === 'player' && e.fleeing);

/** 今この個体に実行可能な行動だけを列挙する（固定の選択肢ではなく、周囲の人・物・関係から導出） */
function affordances(w, me, trig, ppl, objs) {
  const o = [], add = (type, target, extra) => o.push({ type, target: target ?? null, ...extra });
  const T = trig.by, cmd = trig.command, speak = me.canSpeak, about = ppl.find((p) => p.id === T);
  const foes = ppl.filter((p) => p.relation === 'foe'), pals = ppl.filter((p) => p.relation === 'ally' || p.relation === 'kin');
  for (const f of foes.slice(0, 4)) { add('attack', f.id); if (f.fleeing) add('pursue', f.id); }
  if (about && about.relation !== 'foe') add('attack', about.id);
  if (foes.length || (about && about.trust < .3)) {
    const from = (foes[0] ?? about).id;
    add('flee', from); if (!me.boss) add('hide', from);
    if ((foes[0] ?? about).kind !== 'monster' || me.kind === 'npc') add('surrender', from);
    if (pals.length < 6 && ppl.some((p) => p.relation === 'kin' && !p.fighting) || me.kind === 'npc') add('call', from);
  }
  if (cmd === 'attack' && about && about.relation !== 'foe') { // 「あいつを倒して」：言及された種か、最寄りの敵
    const g = ppl.filter((p) => p.kind === 'monster' && p.id !== T && p.relation !== 'ally' && (trig.mention?.kind === 'species' ? p.species === trig.mention.id : trig.mention?.kind === 'boss' ? p.boss : p.relation === 'foe'))[0];
    if (g) { const e = o.find((x) => x.type === 'attack' && x.target === g.id); if (e) e.ordered = true; else add('attack', g.id, { ordered: true }); }
  }
  if (about) {
    add('observe', about.id); add('truce', about.id); add('leave', about.id); add('threaten', about.id);
    if (about.kind !== 'monster' || me.kind === 'npc') add('ally', about.id, { asked: !!(trig.feats?.ally || cmd === 'follow' || cmd === 'attack' || cmd === 'protect'), against: trig.mention?.kind === 'species' ? trig.mention.id : null });
    if (speak) { add('talk', about.id); if (about.gold > 0) add('demand', about.id, { gold: clamp(Math.round(about.gold * .4), 5, 80) }); if (me.gold >= 5) add('give', about.id, { gold: Math.min(me.gold, Math.max(5, Math.round(me.gold * .5))) }); }
    if (me.items?.potion && about.hp < .5) add('give', about.id, { item: 'potion' });
    if (cmd === 'wait' || trig.type === 'they_yield') add('wait', about.id);
    if (me.merchant && about.kind === 'player') add('trade', about.id);
    if (cmd === 'lead' || trig.mention?.kind === 'poi' || trig.mention?.kind === 'seal') { const p = pickPoi(w, me, trig.mention); if (p) add('lead', about.id, { poi: p.id, poiName: p.name }); }
    if ((cmd === 'seal' || cmd === 'portal') && me.kind === 'npc') { const p = pickPoi(w, me, cmd === 'seal' ? { kind: 'seal' } : { kind: 'poi', id: 'portal' }); if (p) add('lead', about.id, { poi: p.id, poiName: p.name, work: true }); }
    if (about.gold >= 30 && speak && about.kind === 'player') add('betray', about.id);
  }
  for (const p of ppl) {
    if ((p.hp < .6 || p.down) && p.relation !== 'foe' && (me.healer || me.items?.potion) && p.dist < 18) add('heal', p.id);
    if ((p.relation === 'ally' || p.relation === 'kin') && p.attackedBy) add('protect', p.id, { from: p.attackedBy });
  }
  for (const x of objs) if (x.type === 'item' && x.dist < 14) add('take', x.id, { item: x.item });
  return o;
}
function pickPoi(w, me, mention) {
  const P = w.map.pois, F = w.floors[me.floor];
  if (!F) return null;
  if (mention?.kind === 'poi') return w.map.poi[mention.id] ?? null;
  const by = (a) => a.sort((p, q) => dist(me, p) - dist(me, q))[0] ?? null;
  if (mention?.kind === 'boss') return w.map.poi.portal;
  if (mention?.kind === 'species') { const s = w.map.spawnSlots.filter((s) => s.species === mention.id).sort((p, q) => dist(me, p) - dist(me, q))[0]; return s ? by(P.filter((p) => Math.hypot(p.x - s.x, p.z - s.z) < 30)) : null; }
  return by(P.filter((p) => p.kind === 'seal' && !F.seals[p.id])) ?? w.map.poi.portal;
}

export function buildSituation(w, me, trig = {}) {
  const near = w.near(me.x, me.z, 24).filter((e) => e !== me && !e.dead && !(e.hide > w.time));
  const by = trig.by && w.get(trig.by); if (by && !near.includes(by) && !by.dead && by.floor === me.floor && dist(by, me) < 45) near.push(by);
  const ppl = near.sort((a, b) => dist(me, a) - dist(me, b)).slice(0, 12).map((e) => {
    const q = me.mind.rel[e.id] ?? { trust: 0, fear: 0, anger: 0, debt: 0 }, st = stanceOf(w, me, e.id);
    const foe = isHostile(w, me, e) || (e.mind && isHostile(w, e, me) && !surrendered(e));
    const att = near.find((x) => (x.act?.target === e.id || (x.lastTarget === e.id && w.time - (x.fightAt ?? -9) < 2)) && x !== e);
    return {
      id: e.id, name: e.kind === 'player' ? 'プレイヤー' : e.name, kind: e.kind, species: e.species ?? null,
      relation: st === 'ally' ? 'ally' : foe ? 'foe' : isKin(w, me, e) && e.kind !== 'player' ? 'kin' : 'neutral',
      stance: st, hp: r2(e.hp / e.maxHp), dist: Math.round(dist(me, e) * 10) / 10, power: Math.round(strength(e)),
      trust: r2(q.trust), fear: r2(q.fear), anger: r2(q.anger), debt: r2(q.debt),
      yielding: surrendered(e), sheathed: !!e.sheathed, fleeing: !!fleeing(e), down: !!e.down, boss: !!e.boss, fighting: w.time - (e.fightAt ?? e.combatAt ?? -99) < 3,
      attackedBy: att?.id ?? null, gold: e.kind === 'player' || e.kind === 'npc' ? e.gold ?? 0 : 0,
    };
  });
  const objs = w.drops.filter((d) => d.floor === me.floor && dist(d, me) < 16).map((d) => ({ id: d.id, type: 'item', item: d.item, name: d.name, dist: r2(dist(d, me)), from: d.from }));
  const foes = ppl.filter((p) => p.relation === 'foe' && !p.yielding), pals = ppl.filter((p) => ['ally', 'kin'].includes(p.relation) && p.dist < 14);
  const mine = strength(me) + .55 * pals.reduce((s, p) => s + p.power, 0), theirs = foes.reduce((s, p) => s + p.power, 0);
  const hp = me.hp / me.maxHp, k = theirs / Math.max(1, mine);
  const danger = foes.length ? clamp(k / (1 + k) + (1 - hp) * .28) : 0;
  const fast = foes.length ? w.get(foes[0].id) : null;
  const sit = {
    v: 1, t: Math.round(w.time * 10) / 10,
    actor: { id: me.id, name: me.name, kind: me.kind, species: me.species ?? null, job: me.job ?? null, style: me.style ?? null, canSpeak: !!me.canSpeak, beast: !!me.beast, boss: !!me.boss, healer: !!me.healer, merchant: !!me.merchant, hp: r2(hp), power: Math.round(strength(me)),
      traits: me.mind.traits, emotion: Object.fromEntries(Object.entries(me.mind.emo).map(([a, b]) => [a, r2(b)])), goal: me.mind.goal, gold: me.gold ?? 0, items: me.items ?? {} },
    state: { danger: r2(danger), cornered: !!me.cornered && w.time - me.cornered < 4, slower: !!fast && fast.spd > me.spd + .3, inCombat: w.time - (me.fightAt ?? -99) < 4, hungry: !!me.hungry,
      plan: me.plan ? { type: me.plan.type, target: me.plan.target, age: r2(w.time - me.plan.at) } : null, home: r2(me.home ? dist(me, me.home) : 0), floor: me.floor, closing: floorClosed(w, me.floor), bossDown: me.kind === 'monster' && me.floor > 0 && w.player.floor === me.floor && !w.ents.some((e) => e.boss && !e.dead) },
    trigger: { type: trig.type ?? 'none', by: trig.by ?? null, text: trig.text ?? null, feats: trig.feats ?? null, command: trig.command ?? null, act: trig.act ?? null, topic: trig.topic ?? null, mention: trig.mention ?? null, unknown: !!trig.unknown, nov: r2(trig.nov ?? 1), about: trig.about ?? null, salience: r2(trig.sal ?? .5) },
    people: ppl, objects: objs,
    memories: me.mind.mem.slice().sort((a, b) => b.t - a.t).slice(0, 7).map((m) => ({ ago: Math.round(w.time - m.t), type: m.type, actor: m.actor, target: m.target ?? null, val: r2(m.val), n: m.n ?? 1, text: m.text })),
    companionSlots: w.companionSlots(), rand: r2(w.rng()),
  };
  sit.options = affordances(w, me, sit.trigger, ppl, objs);
  return sit;
}
export { isHuman, rel, spec, pickPoi };
