import { TUNING } from './config.js';
import { angDiff, clamp, dist, yawTo } from './rng.js';
import { canStrike, isHostile, isHuman, ownerOf, spec, surrendered } from './relations.js';

export function stat(e, k) {
  let v = e[k];
  if (e.buffs) for (const b of e.buffs) if (b.stats[k]) v *= b.stats[k];
  if (k === 'spd') { if (e.st.slow) v *= 1 - e.st.slow.power; }
  return v;
}
export const mitigation = (def) => 60 / (60 + Math.max(0, def));

/** src の攻撃が tgt に当たってよいか */
export function mayHit(w, src, tgt) {
  if (tgt.dead || tgt === src || tgt.down) return false;
  if (src.kind === 'player') return canStrike(w, src, tgt);
  if (src.kind === 'spirit') return tgt.kind === 'monster' && canStrike(w, ownerOf(w, src), tgt) && isHostile(w, src, tgt);
  return isHostile(w, src, tgt) || src.act?.target === tgt.id || src.plan?.target === tgt.id && src.plan.type === 'attack';
}

export function dealDamage(w, src, tgt, raw, o = {}) {
  if (tgt.dead || tgt.down) return 0;
  if (tgt.inv > 0 && !o.dot) { w.fx({ type: 'evade', id: tgt.id }); return 0; }
  const own = src && ownerOf(w, src);
  let v = raw * mitigation(o.dot ? stat(tgt, 'def') * .4 : stat(tgt, 'def')), crit = false;
  if (!o.dot) {
    v *= .92 + w.rng() * .16;
    if (src && w.rng() < (src.crit ?? .04)) { crit = true; v *= 1.7 + (src.mods?.critDmg ?? 0); }
  }
  if (tgt.kind === 'player' && own?.species) v *= 1 - TUNING.LEARN_STEP * (tgt.bestiary[own.species]?.learn ?? 0);
  v = Math.max(1, Math.round(v));
  if (tgt.shield) { const a = Math.min(tgt.shield.v, v); tgt.shield.v -= a; v -= a; if (tgt.shield.v <= 0) tgt.shield = null; }
  const real = Math.min(v, tgt.hp);
  const before = tgt.hp / tgt.maxHp;
  tgt.hp -= real; tgt.hurtAt = w.time;
  w.fx({ type: 'hit', id: tgt.id, v, crit, dot: !!o.dot, src: src?.id });
  if (own) {
    if (tgt.kind === 'monster' && isHuman(own)) tgt.contrib[own.id] = (tgt.contrib[own.id] ?? 0) + real;
    if (tgt.kind === 'monster' && own.kind === 'monster') tgt.contrib['*' + own.id] = (tgt.contrib['*' + own.id] ?? 0) + real;
    if (own.kind === 'monster' && isHuman(tgt)) own.contrib[tgt.id] = (own.contrib[tgt.id] ?? 0) + real * TUNING.CONTRIB_TANK;
    if (own.kind === 'player') { own.lastFoe = tgt.id; own.combatAt = w.time; }
    if (tgt.kind === 'player') tgt.combatAt = w.time;
    const leech = (own.mods?.leech ?? 0) + (o.leech ?? 0);
    if (leech && src === own && real > 0) heal(w, own, own, real * leech, true);
  }
  if (!o.dot && o.kb && !tgt.boss && tgt.hp > 0) {
    const a = own && src ? yawTo(src, tgt) : 0, k = o.kb / Math.max(1, tgt.size ?? 1) * (tgt.act ? .3 : 1); // 予備動作中は踏ん張る（連打で完封できないように）
    tgt.kx = Math.sin(a) * k * 5; tgt.kz = Math.cos(a) * k * 5;
  }
  if (tgt.channel) tgt.channel = null;
  if (tgt.kind === 'player' && w.channel && !o.dot) { w.channel = null; w.log('妨害され、作業が中断した', 'warn'); }
  w.onDamage(own, tgt, real, before, o);
  if (tgt.hp <= 0) { tgt.hp = 0; w.onDeath(tgt, own); }
  return real;
}

export function heal(w, src, tgt, amount, quiet) {
  if (tgt.dead) return 0;
  const v = Math.min(amount, tgt.maxHp - tgt.hp);
  if (v <= 0) return 0;
  tgt.hp += v;
  if (!quiet) w.fx({ type: 'heal', id: tgt.id, v: Math.round(v) });
  // 回復貢献：対象が参加している戦闘すべてに加算
  if (src && isHuman(src) && src !== tgt) for (const m of w.ents) if (m.kind === 'monster' && !m.dead && m.contrib[tgt.id]) m.contrib[src.id] = (m.contrib[src.id] ?? 0) + v * TUNING.CONTRIB_HEAL;
  return v;
}

export function applyStatus(w, src, tgt, s, atk) {
  if (tgt.dead || tgt.inv > 0) return;
  let dur = s.dur;
  if (tgt.boss && (s.type === 'stun' || s.type === 'fear')) dur *= .3;
  if (tgt.boss && s.type === 'slow') dur *= .5;
  if ((s.type === 'stun') && tgt.stunImm > w.time) return;
  const cur = tgt.st[s.type];
  const dps = atk * s.power * (1 + (ownerOf(w, src).mods?.dot ?? 0));
  tgt.st[s.type] = { t: Math.max(cur?.t ?? 0, dur), power: Math.max(cur?.power ?? 0, s.power), dps: Math.max(cur?.dps ?? 0, dps), src: src.id, tick: cur?.tick ?? .5 };
  if (s.type === 'stun') { tgt.stunImm = w.time + dur + 4; if (tgt.act && !tgt.boss) tgt.act = null; }
}
export function tickStatus(w, e, dt) {
  const st = e.st;
  for (const k in st) {
    const s = st[k];
    s.t -= dt;
    if ((k === 'poison' || k === 'burn') && (s.tick -= dt) <= 0) {
      s.tick += .5;
      const src = w.get(s.src);
      dealDamage(w, src ?? null, e, s.dps * .5, { dot: true });
      if (e.dead || e.down || e.st !== st) return;
    }
    if (s.t <= 0) delete st[k];
  }
  if (e.buffs?.length) { for (const b of e.buffs) b.t -= dt; e.buffs = e.buffs.filter((b) => b.t > 0); }
  if (e.shield && (e.shield.t -= dt) <= 0) e.shield = null;
  if (e.hot) { heal(w, e, e, e.hot.v * dt, true); if ((e.hot.t -= dt) <= 0) e.hot = null; }
  if (e.inv > 0) e.inv -= dt;
  if (e.kx || e.kz) {
    e.map.move(e, e.kx * dt, e.kz * dt);
    const d = Math.pow(.002, dt); e.kx *= d; e.kz *= d;
    if (Math.abs(e.kx) + Math.abs(e.kz) < .2) e.kx = e.kz = 0;
  }
}

const inCone = (s, yaw, t, range, arc) => {
  const d = dist(s, t) - (t.r ?? .4);
  return d <= range && (arc >= 6.28 || d < .4 || Math.abs(angDiff(yaw, yawTo(s, t))) <= arc / 2);
};

/** 魂スキル・モンスター技・通常攻撃の共通実装 */
export function cast(w, src, fx, o = {}) {
  const yaw = o.yaw ?? src.yaw, atk = stat(src, 'atk') * (o.mul ?? 1);
  const near = (r) => w.near(src.x, src.z, r + 3);
  const hit = (t, mult = fx.mult) => {
    const d = dealDamage(w, src, t, atk * mult, { kb: fx.kb, leech: fx.leech });
    if (d || t.shield) { if (fx.status) applyStatus(w, src, t, fx.status, atk); if (fx.status2) applyStatus(w, src, t, fx.status2, atk); }
  };
  switch (fx.kind) {
    case 'melee': case 'cone': {
      const go = () => { if (src.dead) return; for (const t of near(fx.range)) if (mayHit(w, src, t) && inCone(src, yaw, t, fx.range, fx.arc)) hit(t); w.fx({ type: 'slash', id: src.id, x: src.x, z: src.z, yaw, range: fx.range, arc: fx.arc, fire: fx.status?.type === 'burn' }); };
      go(); for (let i = 1; i < (fx.hits ?? 1); i++) w.later(i * fx.gap, go);
      break;
    }
    case 'nova':
      for (const t of near(fx.radius)) if (mayHit(w, src, t) && dist(src, t) - t.r <= fx.radius) hit(t);
      w.fx({ type: 'nova', x: src.x, z: src.z, r: fx.radius, kind: fx.status?.type });
      if (fx.zone) addZone(w, src, src.x, src.z, { ...fx.zone, status: fx.status }, atk);
      break;
    case 'charge':
      src.dash = { yaw, left: fx.dist, speed: fx.speed, fx, hit: new Set(), atk, trail: 0 };
      if (src.kind === 'player') src.inv = Math.max(src.inv, .15);
      break;
    case 'leap': {
      const d = Math.min(fx.range, o.dist ?? fx.range), T = src.kind === 'monster' ? .5 : .38;
      src.leap = { yaw, speed: d / T, t: T, T, fx, atk };
      if (src.kind === 'player') src.inv = Math.max(src.inv, T);
      break;
    }
    case 'proj':
      for (let i = 0; i < fx.count; i++) {
        const a = fx.spread > 6 ? yaw + i / fx.count * fx.spread : yaw + (fx.count > 1 ? (i / (fx.count - 1) - .5) * fx.spread : 0);
        w.projs.push({ id: w.nid('p'), src: src.id, x: src.x + Math.sin(a) * .6, z: src.z + Math.cos(a) * .6, yaw: a, speed: fx.speed, left: fx.range, r: fx.r ?? .45, atk, fx, hit: new Set(), homing: fx.homing ? o.target : null, floor: src.floor });
      }
      w.fx({ type: 'shoot', id: src.id });
      break;
    case 'heal':
      if (fx.hot) src.hot = { v: src.maxHp * fx.pct / fx.hot, t: fx.hot }; else heal(w, src, src, src.maxHp * fx.pct);
      w.fx({ type: 'aura', id: src.id, kind: 'heal' });
      break;
    case 'buff': {
      const own = ownerOf(w, src);
      for (const t of [src, ...(fx.radius ? near(fx.radius).filter((t) => t !== src && !t.dead && dist(src, t) <= fx.radius && w.areAllies(own, t)) : [])]) (t.buffs ??= []).push({ stats: fx.stats, t: fx.dur });
      w.fx({ type: 'aura', id: src.id, kind: 'buff' });
      break;
    }
    case 'shield':
      src.shield = { v: src.maxHp * fx.pct, t: fx.dur };
      if (fx.stats) (src.buffs ??= []).push({ stats: fx.stats, t: fx.dur });
      w.fx({ type: 'aura', id: src.id, kind: 'shield' });
      break;
    case 'zone': {
      const t = fx.at === 'target' && o.target ? w.get(o.target) : null;
      addZone(w, src, t?.x ?? src.x, t?.z ?? src.z, fx, atk);
      break;
    }
    case 'pull':
      for (const t of near(fx.range)) if (mayHit(w, src, t) && inCone(src, yaw, t, fx.range, fx.arc ?? .7)) {
        hit(t);
        if (!t.boss && !t.dead) { const d = dist(src, t) - 1.8, a = yawTo(t, src); if (d > 0) { t.kx = Math.sin(a) * d * 6; t.kz = Math.cos(a) * d * 6; } }
      }
      w.fx({ type: 'slash', id: src.id, x: src.x, z: src.z, yaw, range: fx.range, arc: .3 });
      break;
    case 'blink':
      w.fx({ type: 'nova', x: src.x, z: src.z, r: 1.4, kind: 'mist' });
      for (let i = 0; i < 12; i++) { const n = fx.dist / 12; if (src.map.blocked(src.x + Math.sin(yaw) * n * 1.5, src.z + Math.cos(yaw) * n * 1.5, true)) break; src.x += Math.sin(yaw) * n; src.z += Math.cos(yaw) * n; }
      if (src.map.blocked(src.x, src.z)) Object.assign(src, src.map.nearestOpen(src.x, src.z));
      src.hide = w.time + fx.hide; src.inv = Math.max(src.inv, .2);
      break;
    case 'summon': w.summon(src, fx); break;
  }
}

export function addZone(w, src, x, z, fx, atk) {
  w.zones.push({ id: w.nid('z'), src: src.id, x, z, r: fx.radius, t: fx.dur, dur: fx.dur, mult: fx.mult, atk, status: fx.status, tick: 0, floor: src.floor, kind: fx.status?.type ?? 'burn' });
}

/** 大きな相手が人に重なったら、足元から押し出す（真上に着地しても居座らせない）。動くのは魔物側だけ */
export function unstack(w, e, dt) {
  for (const t of w.near(e.x, e.z, e.r + 1.5)) {
    if (t === e || t.kind === 'monster' || t.dead) continue;
    const d = dist(e, t), need = e.r + (t.r ?? .45); if (d >= need) continue;
    const a = d > .05 ? Math.atan2(e.x - t.x, e.z - t.z) : (e.yaw ?? 0) + Math.PI, s = Math.min(need - d, 7 * dt);
    e.map.move(e, Math.sin(a) * s, Math.cos(a) * s);
  }
}
export function tickMotion(w, e, dt) {
  if (e.dash) {
    const d = e.dash, step = Math.min(d.left, d.speed * dt);
    const blocked = e.map.move(e, Math.sin(d.yaw) * step, Math.cos(d.yaw) * step);
    e.yaw = d.yaw; d.left -= step;
    for (const t of w.near(e.x, e.z, 3 + e.r)) if (!d.hit.has(t.id) && mayHit(w, e, t) && dist(e, t) < e.r + t.r + .7) {
      d.hit.add(t.id); dealDamage(w, e, t, d.atk * d.fx.mult, { kb: d.fx.kb });
      if (d.fx.status) applyStatus(w, e, t, d.fx.status, d.atk);
    }
    if (d.fx.trail && (d.trail -= step) <= 0) { d.trail = 1.6; addZone(w, e, e.x, e.z, d.fx.trail, d.atk); }
    if (d.left <= 0 || blocked) {
      e.dash = null;
      if (blocked && e.kind === 'monster' && d.fx.dist > 9) { applyStatus(w, e, e, { type: 'stun', dur: 1.5, power: 1 }, 0); w.fx({ type: 'nova', x: e.x, z: e.z, r: 1.5 }); }
    }
    return true;
  }
  if (e.leap) {
    const l = e.leap, step = l.speed * dt;
    e.map.move(e, Math.sin(l.yaw) * step, Math.cos(l.yaw) * step);
    l.t -= dt; e.y = Math.sin(clamp(1 - l.t / l.T) * Math.PI) * 2.2;
    if (l.t <= 0) { e.y = 0; e.leap = null; cast(w, e, { kind: 'nova', radius: l.fx.radius, mult: l.fx.mult, status: l.fx.status, kb: 2 }); }
    return true;
  }
  return false;
}

export function tickProjectiles(w, dt) {
  for (const p of w.projs) {
    const src = w.get(p.src);
    if (!src || src.dead) { p.left = 0; continue; }
    if (p.homing) { const t = w.get(p.homing); if (t && !t.dead && !(t.hide > w.time)) p.yaw += clamp(angDiff(p.yaw, yawTo(p, t)), -p.fx.homing * dt, p.fx.homing * dt); }
    const n = Math.max(1, Math.ceil(p.speed * dt / .5));
    for (let i = 0; i < n && p.left > 0; i++) {
      const s = p.speed * dt / n;
      p.x += Math.sin(p.yaw) * s; p.z += Math.cos(p.yaw) * s; p.left -= s;
      if (src.map.opaque(p.x, p.z)) { p.left = 0; break; }
      for (const t of w.near(p.x, p.z, 3)) {
        if (p.hit.has(t.id) || !mayHit(w, src, t) || dist(p, t) > p.r + t.r) continue;
        p.hit.add(t.id);
        if (dealDamage(w, src, t, p.atk * p.fx.mult, {}) && p.fx.status) applyStatus(w, src, t, p.fx.status, p.atk);
        if (!p.fx.pierce) { p.left = 0; break; }
      }
    }
  }
  w.projs = w.projs.filter((p) => p.left > 0);
  for (const z of w.zones) {
    z.t -= dt;
    if ((z.tick -= dt) > 0) continue;
    z.tick = .5;
    const src = w.get(z.src); if (!src || src.dead) continue;
    for (const t of w.near(z.x, z.z, z.r + 2)) if (dist(z, t) <= z.r + t.r * .5 && mayHit(w, src, t)) {
      dealDamage(w, src, t, z.atk * z.mult * .5 * (1 + (src.mods?.dot ?? 0)), { dot: true });
      if (z.status && !t.dead) applyStatus(w, src, t, z.status, z.atk);
    }
  }
  w.zones = w.zones.filter((z) => z.t > 0);
}

/** モンスター／NPC／霊が target と戦う（接近→予備動作→発動）。毎刻みエンジン側で処理。 */
export function fightTick(w, me, t, dt) {
  me.fightAt = w.time;
  if (me.act) return actTick(w, me, dt);
  const d = dist(me, t) - t.r, moves = me.moves;
  me.cd ??= {};
  let best = null;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if ((me.cd[i] ?? 0) > w.time || (m.below && me.hp / me.maxHp > m.below)) continue;
    const range = m.kind === 'charge' ? m.dist : m.kind === 'summon' ? 20 : m.kind === 'nova' ? (m.range ?? m.radius) : m.range ?? 3;
    if (d > range * .92 || d < (m.min ?? (m.kind === 'charge' || m.kind === 'proj' && m.count < 6 && !me.flying ? 2.2 : 0))) continue;
    if (['proj', 'charge', 'pull'].includes(m.kind) && !w.map.visible(me.x, me.z, t.x, t.z)) continue;
    if (!best || (m.cd > moves[best.i].cd)) best = { i, m };
  }
  const gcd = me.gcd > w.time;
  if (best && !gcd) {
    const u = clamp(best.m.windup * (me.boss && me.hp / me.maxHp < .4 ? .8 : 1), .2, 2);
    me.act = { i: best.i, m: best.m, t: u, T: u, target: t.id, yaw: yawTo(me, t), dist: dist(me, t) };
    me.yaw = me.act.yaw;
    return;
  }
  // 位置取り：近接は包囲、遠隔・飛行は間合いを保つ
  const keep = me.flying && moves.some((m) => m.kind === 'proj') ? 5.5 : moves[0].kind === 'melee' ? moves[0].range * .7 : 1.4;
  if (d > keep) {
    const n = me.slotAng ??= (w.rng() - .5) * 2.2, a = yawTo(t, me) + (d < 7 ? n * .5 : 0), k = keep * .8 + t.r;
    w.steer(me, t.x + Math.sin(a) * k, t.z + Math.cos(a) * k, stat(me, 'spd'), dt);
  } else {
    me.yaw += clamp(angDiff(me.yaw, yawTo(me, t)), -6 * dt, 6 * dt);
    if (gcd || !best) { const s = (me.slotAng ?? 0) > 0 ? 1 : -1; w.steer(me, me.x + Math.cos(me.yaw) * s * 2, me.z - Math.sin(me.yaw) * s * 2, stat(me, 'spd') * .25, dt, true); }
  }
}
export function actTick(w, me, dt) {
  const a = me.act; a.t -= dt;
  const t = w.get(a.target);
  if (t && a.t > .18 && a.m.kind !== 'charge') { a.yaw += clamp(angDiff(a.yaw, yawTo(me, t)), -2.5 * dt, 2.5 * dt); me.yaw = a.yaw; }
  if (a.t > 0) return;
  me.act = null; me.atkAt = w.time;
  me.cd[a.i] = w.time + a.m.cd * (.9 + w.rng() * .25);
  me.gcd = w.time + (me.boss ? .55 : .8) + w.rng() * .4;
  cast(w, me, a.m, { yaw: a.yaw, target: a.target, dist: a.dist });
}
export { surrendered, isHostile, spec };
