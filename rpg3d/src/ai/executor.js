// 採用された行動をゲーム内の実際の動作に変換して最後までやり切る層。毎刻みエンジン側で進む（AIは呼ばない）。
import { ITEMS } from '../data/npcs.js';
import { dist, yawTo } from '../core/rng.js';
import { cast, fightTick, heal, stat } from '../core/combat.js';
import { activateSeal, openPortal, sealsDone, sealsNeeded } from '../core/season.js';
import { adjust, isHostile, setStance, spec, stanceOf, surrendered } from '../core/relations.js';
import { remember, spreadRumor } from './mind.js';
import { ACTIONS } from './validator.js';
import { TUNING } from '../core/config.js';

export function startPlan(w, me, plan) {
  const old = me.plan; if (old?.type === 'surrender' && plan.type !== 'surrender') me.kneel = false;
  me.plan = { next: [], ...plan, at: w.time, until: w.time + (plan.dur ?? ACTIONS[plan.type].dur) };
  const t = plan.target, p = me.plan;
  if (!['attack', 'protect', 'ally', 'pursue'].includes(p.type)) me.act = null;
  switch (p.type) {
    case 'attack': case 'pursue': setStance(w, me, t, 'enemy', 60); break;
    case 'truce': setStance(w, me, t, 'truce', 90); pacify(w, me, t); break;
    case 'leave': if (t) setStance(w, me, t, 'truce', 60); break;
    case 'observe': case 'talk': case 'demand': case 'trade': if (t && stanceOf(w, me, t) !== 'ally') setStance(w, me, t, 'truce', p.type === 'demand' ? 16 : 6); if (p.type === 'demand' && t === w.player.id) w.log(`${me.name}に${p.gold}Gを要求されている（「話す・動作」から払える）`, 'warn'); break;
    case 'give': if (p.gold && t && stanceOf(w, me, t) !== 'ally') setStance(w, me, t, 'truce', 12); break;
    case 'ally': {
      const L = w.get(t);
      setStance(w, me, t, 'ally', me.kind === 'npc' ? 900 : 480); me.leader = t; adjust(me, t, { anger: -1 });
      // 手を組んだら、周囲の同族にも「あいつは敵ではない」と伝わる
      if (me.kind === 'monster' && L?.kind === 'player') for (const k of w.near(me.x, me.z, 12)) if (k !== me && k.kind === 'monster' && spec(k).tribe === spec(me).tribe && !k.boss && k.mind.emo.anger < .5) setStance(w, k, t, 'truce', 25);
      if (L?.kind === 'player') w.log(`${me.name}と共闘することになった`, 'great');
      break;
    }
    case 'surrender': me.kneel = true; w.percept({ type: 'yield', actor: me, target: w.get(t), x: me.x, z: me.z, radius: 16 }); if (t === w.player.id) w.log(`${me.name}が降伏した。見逃すか、討つか、力を借りるか——`, 'item'); break;
    case 'call': remember(w, me, { type: 'self_call', actor: me.id, val: 0, sal: .6, text: '助けを呼んだ' }); w.fx({ type: 'call', id: me.id }); w.percept({ type: 'call', actor: me, target: t ? w.get(t) : null, x: me.x, z: me.z, radius: 30 }); break;
    case 'threaten': w.fx({ type: 'threat', id: me.id }); w.percept({ type: 'menace', actor: me, target: w.get(t), x: me.x, z: me.z, radius: 12, tags: { threat: .5 } }); break;
  }
}
/** 停戦は個体間の約束。相手に付き従う者へも及ぶ */
function pacify(w, me, id) { adjust(me, id, { anger: -.3 }); me.mind.emo.anger *= .5; if (id === w.player.id && me.kind === 'monster') me.mind.witness = { kind: 'mercy', t: w.time }; }

export function endPlan(w, me, ok = true) {
  const p = me.plan; me.plan = null; if (!p) return;
  if (p.type === 'surrender') me.kneel = false;
  if (ok && p.next?.length) { const [n, ...rest] = p.next; if (!n.target || (w.get(n.target) && !w.get(n.target).dead)) startPlan(w, me, { ...n, next: rest, source: p.source, trig: p.trig, reason: p.reason }); }
}

const face = (me, t) => { me.yaw = yawTo(me, t); };

/** @returns 移動を制御したら true（本能側は何もしない） */
export function runPlan(w, me, dt) {
  const p = me.plan; if (!p) return false;
  const t = p.target ? (p.type === 'take' ? w.drops.find((d) => d.id === p.target) : w.get(p.target)) : null;
  if (p.target && (!t || t.dead || t.floor !== me.floor)) { endPlan(w, me, p.type === 'call'); return false; }
  const late = w.time > p.until, spd = stat(me, 'spd'), d = t ? dist(me, t) : 0;
  switch (p.type) {
    case 'attack':
      if (t.down || (late && w.time - (t.hurtAt ?? 0) > 8) || surrendered(t) && w.time - p.at > .4 && me.mind.emo.anger < .75 || (me.home && me.kind === 'monster' && !me.boss && dist(me, me.home) > 60)) { endPlan(w, me); return false; }
      if (t.hide > w.time) { w.steer(me, t.x, t.z, 0, dt); return true; }
      if (p.lastHp !== t.hp) { p.lastHp = t.hp; p.until = Math.max(p.until, w.time + 8); }
      fightTick(w, me, t, dt); return true;
    case 'pursue':
      if (late || d > 45) { endPlan(w, me); return false; }
      if (d < 3) { startPlan(w, me, { type: 'attack', target: t.id, reason: p.reason, source: p.source }); return true; }
      w.steer(me, t.x, t.z, spd * 1.12, dt); return true;
    case 'flee': return flee(w, me, t ?? w.nearestFoe(me, 24), p, dt, late);
    case 'hide': {
      if (late) { endPlan(w, me); return false; }
      if (!p.spot) { p.spot = coverSpot(w, me, t); if (!p.spot) { p.type = 'flee'; return true; } }
      if (dist(me, p.spot) > 1) w.steer(me, p.spot.x, p.spot.z, spd * 1.05, dt); else { me.hide = w.time + .3; if (t) face(me, t); }
      return true;
    }
    case 'surrender': {
      face(me, t); me.fightAt = -99;
      const away = d > 14 || (t.sheathed && w.time - p.at > 2.5);
      if (late || away) {
        w.percept({ type: 'spare', actor: t, target: me, x: me.x, z: me.z, radius: 16, tags: { help: .7 } });
        if (t.kind === 'player' && me.kind === 'monster') me.mind.witness = { kind: 'mercy', t: w.time };
        setStance(w, me, t.id, 'truce', 120); if (me.plan === p) endPlan(w, me);
      }
      return true;
    }
    case 'call': endPlan(w, me); return true;
    case 'ally': return follow(w, me, t, dt);
    case 'protect': {
      const foe = w.nearestFoe(t, 9, me) ?? w.nearestFoe(me, 9);
      if (late || !foe) { endPlan(w, me); return false; }
      setStance(w, me, foe.id, 'enemy', 20); fightTick(w, me, foe, dt); return true;
    }
    case 'truce': if (late) { endPlan(w, me); return false; } face(me, t); if (d < 4) w.steer(me, me.x - Math.sin(me.yaw) * 3, me.z - Math.cos(me.yaw) * 3, spd * .4, dt, true); return true;
    case 'leave': {
      if (late) { if (me.leader === p.target) dismiss(w, me); endPlan(w, me); return false; }
      if (me.leader) dismiss(w, me);
      const h = me.home && dist(me, me.home) > 6 ? me.home : p.spot ??= awaySpot(w, me, t) ?? me;
      w.steer(me, h.x, h.z, spd * .7, dt); return true;
    }
    case 'give': case 'betray': {
      if (late) { endPlan(w, me); return false; }
      if (d > 2.4) { w.steer(me, t.x, t.z, spd * (p.type === 'betray' ? 1.1 : .9), dt); return true; }
      face(me, t);
      if (p.type === 'give') {
        if (p.item) { me.items[p.item]--; if (t.items) t.items[p.item] = (t.items[p.item] ?? 0) + 1; else heal(w, me, t, t.maxHp * .4); } else { const g = Math.min(p.gold, me.gold); me.gold -= g; if (t.gold !== undefined) t.gold += g; p.gold = g; }
        if (t === w.player) w.log(`${me.name}から${p.item ? ITEMS[p.item].name : p.gold + 'G'}を受け取った`, 'item');
        if (t.mind) w.percept({ type: 'gift', actor: me, target: t, x: t.x, z: t.z, radius: 12, tags: { help: .5 } });
        endPlan(w, me);
      } else {
        const g = Math.min(80, Math.round(t.gold * .3)); t.gold -= g; me.gold += g; w.log(`${me.name}に${g}Gを奪われた！　倒すか話をつければ取り返せる`, 'warn'); w.fx({ type: 'steal', id: me.id });
        me.stolen = (me.stolen ?? 0) + g; dismiss(w, me); w.percept({ type: 'theft', actor: me, target: t, x: t.x, z: t.z, radius: 16, tags: { harm: .5 } });
        startPlan(w, me, { type: 'flee', target: t.id, reason: '奪って逃げる', source: p.source });
      }
      return true;
    }
    case 'demand':
      if (p.paid) { setStance(w, me, t.id, 'truce', 180); w.requestAI(me, { type: 'paid', by: t.id, sal: .9 }); endPlan(w, me); return true; }
      if (late || d > 16) { const by = t.id; me.mind.stance[by] = undefined; delete me.mind.stance[by]; endPlan(w, me); w.requestAI(me, { type: 'demand_refused', by, sal: .95 }); return true; }
      face(me, t); if (d > 4) w.steer(me, t.x, t.z, spd * .7, dt); return true;
    case 'take': {
      if (late) { endPlan(w, me); return false; }
      if (d > 1.1) { w.steer(me, t.x, t.z, spd * .9, dt); return true; }
      if ((p.eat = (p.eat ?? 0) + dt) < 1.4) return true;
      w.drops = w.drops.filter((x) => x !== t); heal(w, null, me, me.maxHp * .25); me.hungry = false;
      const from = t.from && w.get(t.from); endPlan(w, me);
      if (from && from !== me) w.percept({ type: 'gift', actor: from, target: me, x: me.x, z: me.z, radius: 12, tags: { help: me.beast || !me.canSpeak ? .75 : .45 } });
      return true;
    }
    case 'heal':
      if (late || (t.hp >= t.maxHp * .95 && !t.down)) { endPlan(w, me); return false; }
      if (d > 3) { w.steer(me, t.x, t.z, spd * 1.05, dt); return true; }
      face(me, t); if ((p.cast = (p.cast ?? 0) + dt) < 1) return true;
      if (me.healer) me.healAt = w.time; else me.items.potion--;
      if (t.down) w.rescue(t, me); else heal(w, me, t, t.maxHp * .4);
      w.fx({ type: 'aura', id: t.id, kind: 'heal' }); if (t.mind) w.percept({ type: 'heal', actor: me, target: t, x: t.x, z: t.z, radius: 10, tags: { help: .5 } });
      endPlan(w, me); return true;
    case 'threaten': case 'observe': case 'talk': case 'trade':
      if (p.type === 'observe' && p.trig?.topic === 'distract' && w.time - p.at < 2.6) { me.yaw = Math.atan2(me.x - t.x, me.z - t.z); return true; } // 本当に目を離す＝逃げる・仕掛ける隙になる
      face(me, t);
      if (p.type === 'observe' && d > 4.5) w.steer(me, t.x, t.z, spd * .35, dt);
      if (p.type === 'trade' && !p.done) { p.done = true; w.fx({ type: 'openShop', id: me.id }); }
      if (!late) return true;
      if (p.type === 'threaten' && d < 4 && !t.sheathed && t.kind === 'player') { endPlan(w, me); if (me.mind.traits.brave > .35) setStance(w, me, t.id, 'enemy', 30); else startPlan(w, me, { type: 'flee', target: t.id, reason: '威嚇が効かない' }); return true; }
      endPlan(w, me); return resume(w, me);
    case 'wait': if (late) { endPlan(w, me); return resume(w, me); } if (w.nearestFoe(me, 6)) { endPlan(w, me); return false; } return true;
    case 'lead': {
      const q = w.map.poi[p.poi];
      if (late) { endPlan(w, me); return false; }
      const foe = w.nearestFoe(me, 7); if (foe && w.time - (foe.fightAt ?? -9) < 3) { fightTick(w, me, foe, dt); return true; }
      if (dist(me, q) < q.r * .55) {
        if (p.work && workAt(w, me, q, dt)) return true;
        w.say(me, me.canSpeak ? '着いたぞ、ここが' + q.name.replace(/（.*/, '') + 'だ' : '（ここだ、と示している）'); endPlan(w, me); return resume(w, me);
      }
      if (d > 13) { face(me, t); p.until += dt; if ((p.stall = (p.stall ?? 0) + dt) > 25) endPlan(w, me); return true; }
      p.stall = 0; w.steer(me, q.x, q.z, spd * .85, dt); return true;
    }
  }
  endPlan(w, me); return false;
}
/** 共闘中だった者は、一時的な行動が終われば同行に戻る */
function resume(w, me) {
  if (me.plan || !me.leader) return !!me.plan;
  if (stanceOf(w, me, me.leader) === 'ally') { me.plan = { type: 'ally', target: me.leader, at: w.time, until: w.time + 300, next: [], reason: '同行を続ける' }; return true; }
  me.leader = null; return false;
}
export const resumeFollow = resume;
export function dismiss(w, me) { if (me.leader) { delete me.mind.stance[me.leader]; me.leader = null; if (me.plan?.type === 'ally') me.plan = null; } }

/** 封印碑・ポータルの操作（NPC） */
export function workAt(w, me, q, dt) {
  const F = w.floors[me.floor], seal = q.kind === 'seal' && !F.seals[q.id], gate = q.kind === 'portal' && !F.portal && sealsDone(w, me.floor) >= sealsNeeded(w, me.floor);
  if (!seal && !gate) return false;
  if (dist(me, q) > 2.6) { w.steer(me, q.x, q.z, stat(me, 'spd'), dt); return true; }
  const need = seal ? TUNING.SEAL_CHANNEL + 1 : TUNING.PORTAL_CHANNEL;
  me.channel ??= { t: 0 }; me.channel.t += dt; me.yaw += dt * .2;
  if (me.channel.t >= need) { me.channel = null; if (seal) activateSeal(w, me.floor, q.id, me); else openPortal(w, me.floor, me); }
  return true;
}

function flee(w, me, from, p, dt, late) {
  const D = from ? dist(me, from) : 99;
  if (late || D > 28) {
    me.mind.emo.fear *= .4; const wasFoe = from; endPlan(w, me);
    if (me.kind === 'monster') { spreadRumor(w, me); if (wasFoe) setStance(w, me, wasFoe.id, null); me.mind.pacified = w.time + 12; }
    return true;
  }
  if (!p.spot || w.time > (p.re ?? 0) || dist(me, p.spot) < 1.5) {
    p.re = w.time + .9; const s = awaySpot(w, me, from);
    if (p.lx !== undefined && Math.hypot(me.x - p.lx, me.z - p.lz) < 1 && D < 6 || !s) { if (!(w.time - (me.cornered ?? -9) < 4)) { me.cornered = w.time; if (from) w.requestAI(me, { type: 'cornered', by: from.id, sal: .9 }); } }
    p.lx = me.x; p.lz = me.z; p.spot = s ?? p.spot ?? me.home ?? me;
  }
  w.steer(me, p.spot.x, p.spot.z, stat(me, 'spd') * 1.12, dt); return true;
}
function awaySpot(w, me, from) {
  if (!from) return me.home;
  let best = null, bs = -1e9; const a0 = yawTo(from, me);
  for (let i = -4; i <= 4; i++) for (const r of [9, 5]) {
    const a = a0 + i * .38, x = me.x + Math.sin(a) * r, z = me.z + Math.cos(a) * r;
    if (!w.map.walkable(me.x, me.z, x, z, .4, me.flying)) continue;
    let s = Math.hypot(x - from.x, z - from.z) + r * .3 - Math.abs(i) * .25; if (me.home) s -= Math.hypot(x - me.home.x, z - me.home.z) * .06;
    if (s > bs) { bs = s; best = { x, z }; }
  }
  return best;
}
function coverSpot(w, me, from) {
  if (!from) return null;
  for (let r = 4; r <= 16; r += 3) for (let i = 0; i < 12; i++) {
    const a = i / 12 * 6.283 + r, x = me.x + Math.sin(a) * r, z = me.z + Math.cos(a) * r;
    if (!w.map.blocked(x, z) && !w.map.visible(x, z, from.x, from.z) && Math.hypot(x - from.x, z - from.z) > dist(me, from) * .8 && w.map.walkable(me.x, me.z, x, z, .4)) return { x, z };
  }
  return null;
}
function follow(w, me, L, dt) {
  if (stanceOf(w, me, L.id) !== 'ally') { dismiss(w, me); me.plan = null; if (L === w.player) w.say(me, me.canSpeak ? '約束の時間だ。ここで別れよう' : '（離れていった）'); return false; }
  const spd = stat(me, 'spd'), d = dist(me, L), weak = me.hp / me.maxHp < .28;
  // 治癒役は回復を優先
  if (me.healer && w.time - (me.healAt ?? -99) > 7) {
    const h = [L, ...w.near(me.x, me.z, 14)].find((e) => !e.dead && e !== me && e.hp / e.maxHp < .65 && (e === L || stanceOf(w, e, L.id) === 'ally' || e.kind === 'npc') && dist(e, me) < 15);
    if (h) { startPlan(w, me, { type: 'heal', target: h.id, reason: '仲間の傷を治す', next: [{ type: 'ally', target: L.id, dur: 300, quiet: true }] }); return true; }
  }
  if (d > 22) { w.steer(me, L.x, L.z, spd * 1.35, dt); me.act = null; if (d > 45) { const q = w.map.nearestOpen(L.x + 2, L.z + 2); me.x = q.x; me.z = q.z; } return true; }
  if (!weak) {
    let foe = L.lastFoe && w.get(L.lastFoe);
    if (!foe || foe.dead || foe === me || dist(foe, L) > 14 || w.time - (L.combatAt ?? L.fightAt ?? -99) > 6 || stanceOf(w, foe, L.id) === 'ally' || surrendered(foe)) foe = w.nearestFoe(L, 11, me);
    if (foe && foe !== me && !(foe.kind === 'monster' && me.kind === 'monster' && spec(foe).tribe === spec(me).tribe && me.mind.traits.loyal > .6)) { me.lastTarget = foe.id; if (isHostile(w, me, foe) || foe.kind === 'monster') { setStance(w, me, foe.id, 'enemy', 8); fightTick(w, me, foe, dt); return true; } }
  } else if (w.time - (me.whine ?? -99) > 25) { me.whine = w.time; w.say(me, me.canSpeak ? '傷が深い……少し下がるぞ' : 'クゥン……'); }
  me.act = null;
  const back = weak ? 6 : 3.2;
  if (d > back) { const a = yawTo(L, me) + (me.slotAng ??= (w.rng() - .5) * 2) * .3; w.steer(me, L.x + Math.sin(a) * back * .8, L.z + Math.cos(a) * back * .8, Math.min(spd * 1.2, d > 8 ? 9 : spd), dt); }
  if (w.time - (me.hurtAt ?? -99) > 6) heal(w, null, me, me.maxHp * .02 * dt, true);
  return true;
}
export { cast };
