// エンジン側の通常行動（本能）。重要な場面以外はここだけで動き、生成AIは関与しない。
import { TUNING } from './config.js';
import { clamp, dist, yawTo } from './rng.js';
import { actTick, fightTick, heal, stat } from './combat.js';
import { isHostile, isHuman, setStance, spec, stanceOf } from './relations.js';
import { decay, onHurt } from '../ai/mind.js';
import { resumeFollow, runPlan, startPlan, workAt } from '../ai/executor.js';
import { NPC_LEADS, NPC_SCHEDULE, elapsedDays, sealsDone, sealsNeeded, usePortal } from './season.js';
import { ADVENTURERS } from '../data/npcs.js';

export function tickMonster(w, m, dt) {
  decay(m, dt);
  if (m.st.stun) { m.act = null; return; }
  const sp = spec(m), p = w.player;
  if (sp.regen && w.time - m.hurtAt > 2) heal(w, null, m, m.maxHp * sp.regen * dt, true);
  if (m.st.fear && !m.act) { w.steer(m, m.x + (m.x - p.x), m.z + (m.z - p.z), stat(m, 'spd'), dt); return; }
  if (m.act) { if (m.kneel) m.act = null; else { actTick(w, m, dt); m.fightAt = w.time; return; } }
  if (m.plan && runPlan(w, m, dt)) return;
  if (m.leader && resumeFollow(w, m)) return;
  // 思考中（外部AIの応答待ち）は話しかけた相手に向き直る。殴られていれば普通に戦う
  if (m.thinking && w.time - (m.hurtAt ?? -9) > 1.2 && w.time - m.thinking < 3) { m.yaw = yawTo(m, p); return; }

  if (w.time > (m.scan ?? 0)) {
    m.scan = w.time + .3 + w.rng() * .2;
    let t = m.foe && w.get(m.foe);
    if (t && (t.dead || t.down || !isHostile(w, m, t) || t.hide > w.time || dist(m, t) > (m.boss ? 40 : 30))) t = null;
    if (!t || w.rng() < .15) {
      const R = m.boss ? 17 : m.beast ? 14 : 12; let bd = 1e9;
      for (const e of w.near(m.x, m.z, R)) {
        if (e === m || e.down || e.hide > w.time || !isHostile(w, m, e)) continue;
        let d = dist(m, e); if (d > R) continue;
        if (stanceOf(w, m, e.id) === 'enemy') d *= .6; if (e.kind === 'spirit') d *= .85;
        if (d < bd && w.map.visible(m.x, m.z, e.x, e.z)) { bd = d; t = e; }
      }
    }
    // 仲間の救援要請に駆けつける
    if (!t && m.mind.alarm && w.time - m.mind.alarm.t < 8) { const a = w.get(m.mind.alarm.foe); if (a && !a.dead && dist(a, m) < 34) { t = a; setStance(w, m, a.id, 'enemy', 30); } }
    if (t && !m.foe) { w.fx({ type: 'aggro', id: m.id }); packAlert(w, m, t); }
    m.foe = t?.id ?? null;
  }
  const t = m.foe && w.get(m.foe);
  if (t && !t.dead) {
    const home = dist(m, m.home), quiet = w.time - Math.max(m.hurtAt ?? -99, m.atkAt ?? -99);
    if (home > (m.boss ? 30 : 38) && quiet > 3) { m.foe = null; m.goHome = true; setStance(w, m, t.id, null); }
    else { m.goHome = false; m.lastTarget = t.id; fightTick(w, m, t, dt); return; }
  }
  // 臆病な種は近づかれると距離を取る
  if (sp.stance === 'timid' && !m.goHome) {
    const h = !p.dead && p.floor === m.floor && stanceOf(w, m, p.id) == null && dist(m, p) < (p.sheathed ? 3.5 : 7) ? p : null;
    if (h) { const a = yawTo(h, m); w.steer(m, m.x + Math.sin(a) * 6, m.z + Math.cos(a) * 6, stat(m, 'spd') * .85, dt); m.wander = null; return; }
  }
  if (sp.eats && !m.hungry && w.rng() < dt * .008) m.hungry = true;
  if (w.time - (m.hurtAt ?? -99) > 9 && m.hp < m.maxHp * (m.woundCap ?? 1)) heal(w, null, m, m.maxHp * (m.goHome || m.boss ? .08 : .012) * dt, true);
  wander(w, m, m.home, m.goHome ? 0 : 7, dt);
  if (m.goHome && dist(m, m.home) < 3) m.goHome = false;
}
/** 群れは鳴き声だけで連携（AI不要） */
function packAlert(w, m, t) {
  if (!spec(m).pack) return;
  for (const e of w.near(m.x, m.z, 9)) if (e !== m && e.species === m.species && !e.foe && !e.plan && isHostile(w, e, t)) e.foe = t.id;
}
function wander(w, m, home, R, dt) {
  if (m.goHome) { w.steer(m, home.x, home.z, stat(m, 'spd'), dt); return; }
  if (!m.wander || w.time > m.wander.until) {
    const rest = w.rng() < .5, a = w.rng() * 6.283, r = Math.sqrt(w.rng()) * R;
    m.wander = { x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r, rest, until: w.time + 2 + w.rng() * 4 };
    if (!rest && w.map.blocked(m.wander.x, m.wander.z, m.flying)) m.wander.rest = true;
  }
  if (!m.wander.rest && dist(m, m.wander) > .8) w.steer(m, m.wander.x, m.wander.z, stat(m, 'spd') * .38, dt);
}

export function tickNpc(w, n, dt) {
  if (n.down) {
    n.down -= dt;
    if (n.down <= 0) { n.down = 0; n.dead = true; n.backAt = w.time + TUNING.DAY_SECONDS; w.log(`${n.name}は力尽き、離脱した`, 'warn'); }
    return;
  }
  decay(n, dt);
  if (n.st.stun) { n.act = null; return; }
  if (n.act) { if (n.kneel) n.act = null; else { actTick(w, n, dt); n.fightAt = w.time; return; } }
  if (n.plan && runPlan(w, n, dt)) return;
  if (n.leader && resumeFollow(w, n)) return;
  if (n.thinking && w.time - (n.hurtAt ?? -9) > 1.2 && w.time - n.thinking < 3) { n.yaw = yawTo(n, w.player); return; }
  if (n.town) { townIdle(w, n, dt); return; }
  if (n.adventurer) adventurer(w, n, dt);
}
function townIdle(w, n, dt) {
  const foe = w.time > (n.scan ?? 0) ? (n.scan = w.time + .4, w.nearestFoe(n, n.guard ? 26 : 8)) : n.foe && w.get(n.foe);
  n.foe = foe && isHostile(w, n, foe) ? foe.id : null;
  if (n.foe) { if (n.guard || n.mind.traits.brave > .7) fightTick(w, n, foe, dt); else startPlan(w, n, { type: 'flee', target: foe.id, reason: '身を守る' }); return; }
  if (dist(n, n.home) > 1.5) w.steer(n, n.home.x, n.home.z, n.spd * .6, dt);
  else if (dist(n, w.player) < 6) n.yaw = yawTo(n, w.player); else n.yaw += Math.sin(w.time * .3 + n.home.x) * dt * .2;
  if (w.time - (n.hurtAt ?? -99) > 6) heal(w, null, n, n.maxHp * .1 * dt, true);
}
/** 冒険者の日課：身の安全 → 戦い → 自分の目的（封印・ポータル・狩り・休憩） */
function adventurer(w, n, dt) {
  const hp = n.hp / n.maxHp;
  if (w.time > (n.scan ?? 0)) {
    n.scan = w.time + .4;
    let f = n.foe && w.get(n.foe); if (!f || f.dead || !isHostile(w, n, f) || dist(f, n) > 16) f = w.nearestFoe(n, n.merchant ? 5 : 9);
    if (!f && !n.merchant) for (const e of w.near(n.x, n.z, 16)) if (isHuman(e) && e !== n && !e.down && stanceOf(w, n, e.id) !== 'enemy' && w.time - (e.hurtAt ?? -99) < 2 && n.mind.traits.kind + n.mind.traits.loyal > .9) { const a = w.nearestFoe(e, 7); if (a && isHostile(w, n, a)) { f = a; break; } }
    n.foe = f?.id ?? null;
    if (n.healer && !n.plan && w.time - (n.healAt ?? -99) > 9) { const h = w.near(n.x, n.z, 12).find((e) => isHuman(e) && e !== n && !e.dead && (e.down || e.hp / e.maxHp < .5) && stanceOf(w, n, e.id) !== 'enemy' && (n.mind.rel[e.id]?.trust ?? 0) > -.3); if (h) { startPlan(w, n, { type: 'heal', target: h.id, reason: '傷ついた者を放っておけない' }); return; } }
  }
  const f = n.foe && w.get(n.foe);
  if (f && !f.dead) {
    if (hp < .3 || (n.merchant && hp < .9)) { startPlan(w, n, { type: 'flee', target: f.id, reason: '傷が深い' }); n.rest = true; return; }
    n.lastTarget = f.id; fightTick(w, n, f, dt); return;
  }
  const P = w.map.poi, F = w.floors[n.floor], day = elapsedDays(w), sch = NPC_SCHEDULE[n.floor];
  if (!F) { wander(w, n, n.home, 6, dt); return; }
  if (w.time - (n.hurtAt ?? -99) > 5) heal(w, null, n, n.maxHp * .025 * dt, true);
  if (n.rest) { if (hp > .9) n.rest = false; const c = P.camp2 && dist(n, P.camp2) < dist(n, P.camp) ? P.camp2 : P.camp; if (dist(n, c) > 5) w.steer(n, c.x + (n.home.x % 3), c.z + 2, n.spd, dt); return; }
  // 目的地の選択
  if (!n.goal2 || w.time > n.goal2.until) {
    const lead = NPC_LEADS.includes(n.id), ids = Object.keys(F.seals), k = ids.findIndex((id, i) => !F.seals[id] && day > sch[i] - .15 * NPC_LEADS.indexOf(n.id));
    let g = null;
    if (F.portal && w.rng() < .4) g = { poi: 'portal', pass: true };
    else if (lead && k >= 0 && (k + NPC_LEADS.indexOf(n.id)) % 2 === 0) g = { poi: ids[k], work: true };
    else if (lead && sealsDone(w, n.floor) >= sealsNeeded(w, n.floor) && day > sch[3] - .3) g = { poi: 'portal', work: true };
    else { const near = w.map.pois.filter((q) => q.kind !== 'portal' && dist(q, n) < 110); g = { poi: (n.merchant || w.rng() < .3 ? [P.camp, P.camp2][w.rng() < .6 ? 0 : 1] : w.rng.pick(near.length ? near : [P.camp])).id }; }
    n.goal2 = { ...g, until: w.time + 70 + w.rng() * 50 };
  }
  const q = P[n.goal2.poi], d = dist(n, q);
  if (n.goal2.pass && d < 4) { usePortal(w, n); n.goal2 = null; return; }
  if (n.goal2.work && d < q.r) { if (workAt(w, n, q, dt)) return; n.goal2.until = 0; return; }
  if (d > Math.min(q.r * .5, 7)) w.steer(n, q.x + (n.slotX ??= (w.rng() - .5) * 6), q.z + (n.slotZ ??= (w.rng() - .5) * 6), n.spd * .72, dt); else wander(w, n, q, 5, dt);
}
export const adventurerDefs = ADVENTURERS;
export { clamp, onHurt };
