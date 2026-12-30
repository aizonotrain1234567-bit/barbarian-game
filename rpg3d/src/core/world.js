// ゲーム世界。描画・入力・UIを一切知らない純ロジック。step(dt, cmd) だけで進み、Node でもそのまま動く。
import { HOUR, SPEC, STEP, TUNING } from './config.js';
import { SPECIES } from '../data/species.js';
import { ADVENTURERS, ITEMS, TOWNSFOLK } from '../data/npcs.js';
import { GameMap } from './map.js';
import { angDiff, clamp, dist, mulberry32, yawTo } from './rng.js';
import { applyStatus, cast, dealDamage, heal, stat, tickMotion, tickProjectiles, tickStatus, unstack } from './combat.js';
import { contributionShare, derive, rewardKill, tickPending } from './progression.js';
import { activateSeal, enterDungeon, floorClosed, gateClosed, isMilestone, newMonth, openPortal, sealsDone, sealsNeeded, skipTime, startFloors, tickSeason, usePortal, elapsedDays } from './season.js';
import { adjust, canStrike, isHostile, isHuman, setStance, spec, stanceOf, surrendered, tribeMood } from './relations.js';
import { createMind, onHurt, perceive } from '../ai/mind.js';
import { Director, playerExpress } from '../ai/director.js';
import { dismiss, endPlan } from '../ai/executor.js';
import { tickMonster, tickNpc } from './behavior.js';

const maps = {};
const P0 = { mx: 0, mz: 0 };
const PRICE = { weapon: (t) => 40 * (t + 1) ** 1.6, armor: (t) => 35 * (t + 1) ** 1.6 };
export const GEAR_MAX = 10;

export class World {
  constructor({ seed = 1, director } = {}) {
    this.rng = mulberry32(seed); this.time = 0; this.month = 1; this.startFloor = 1; this.monthStart = 0; this.lastHour = 0;
    this.ids = 0; this.events = []; this.logs = []; this.timers = []; this.projs = []; this.zones = []; this.drops = [];
    this.floors = {}; this.tribes = {}; this.ents = []; this.byId = new Map(); this.grid = new Map();
    this.ai = director ?? new Director();
    this.stats = { kills: 0, deaths: 0, plans: {} };
    this.player = this.#makePlayer();
    this.npcs = [...ADVENTURERS.map((d) => this.#makeNpc(d, false)), ...TOWNSFOLK.map((d) => this.#makeNpc(d, true))];
    newMonth(this, true);
    this.enterFloor(0, 'square');
  }
  mapOf(f) { return (maps[f] ??= new GameMap(f)); }
  get map() { return this.mapOf(this.player.floor); }
  nid(p) { return p + ++this.ids; }
  get(id) { return this.byId.get(id); }

  #base(o) { return { st: {}, buffs: [], y: 0, yaw: 0, r: .45, inv: 0, crit: .04, contrib: {}, hurtAt: -99, dead: false, kx: 0, kz: 0, ...o }; }
  #makePlayer() {
    const p = this.#base({ id: 'player', kind: 'player', name: 'あなた', floor: 0, x: 0, z: 10, size: 1, level: 1, exp: 0, totalExp: 0, gold: 50, weapon: 0, armor: 0, souls: [], pending: [], bestiary: {}, items: { potion: 3, meat: 2, smoke: 1 }, stamina: TUNING.PLAYER.stamina, foes: {}, combo: 0, atkReady: 0, sheathed: false, lock: null, explored: {}, found: {} });
    derive(p); p.hp = p.maxHp; return p;
  }
  #makeNpc(d, town) {
    const moves = d.healer ? [{ kind: 'proj', count: 1, spread: 0, speed: 16, range: 11, mult: .9, windup: .5, cd: 1.5 }]
      : [{ kind: 'melee', range: d.weapon === 'spear' ? 3 : 2.5, arc: 1.7, mult: 1, windup: .35, cd: d.weapon === 'dagger' ? .8 : 1.1 }, ...(d.weapon === 'axe' ? [{ kind: 'nova', radius: 3.4, range: 2.6, mult: 1.4, windup: .7, cd: 7 }] : []), ...(d.weapon === 'sword' ? [{ kind: 'charge', dist: 6, speed: 16, mult: 1.4, windup: .4, cd: 6 }] : [])];
    return this.#base({ id: d.id, kind: 'npc', name: d.name, job: d.job, style: d.style, def0: d, town, adventurer: !town, shop: d.shop, merchant: !!d.merchant, healer: !!d.healer, ...(d.guard ? { guard: true } : {}), color: d.color, hair: d.hair, weaponKind: d.weapon, canSpeak: true, size: 1, floor: town ? 0 : 1,
      x: d.at?.[0] ?? 0, z: d.at?.[1] ?? 0, home: { x: d.at?.[0] ?? 0, z: d.at?.[1] ?? 0 }, maxHp: d.hp, hp: d.hp, atk: d.atk, def: d.def, spd: d.spd, gold: d.gold ?? 40, items: { potion: d.shop ? 0 : 2 }, moves, mind: createMind(d.traits, d.goalText), map: null });
  }
  #makeMonster(species, x, z, floor, extra) {
    const s = SPECIES[species];
    return this.#base({ id: this.nid('m'), kind: 'monster', species, name: s.name, floor, x, z, home: { x, z }, yaw: this.rng() * 6.28, r: Math.max(.35, s.size * .48), size: s.size, boss: !!s.boss, flying: !!s.flying, beast: s.beast || (s.intellect === 0 && !s.construct && ['quad', 'frog'].includes(s.shape)), canSpeak: s.intellect === 2 || (s.intellect === 1 && !s.beast), style: s.style,
      maxHp: s.hp, hp: s.hp, atk: s.atk, def: s.def, spd: s.spd, moves: s.moves, map: this.mapOf(floor), gold: Math.round(this.rng.range(s.gold[0], s.gold[1])),
      mind: createMind(jitter(s.traits, this.rng), s.boss ? 'ポータルを守り、侵入者を退ける' : s.stance === 'aggro' ? '縄張りを守り、獲物を狩る' : '静かに暮らす'), ...extra });
  }

  // ───── 出来事の通知 ─────
  fx(e) { this.events.push({ t: this.time, ...e }); if (this.events.length > 400) this.events.splice(0, 100); }
  log(text, kind = '') { this.logs.push({ t: this.time, text, kind }); if (this.logs.length > 120) this.logs.shift(); this.fx({ type: 'log', text, kind }); }
  say(e, text) { if (!text) return; e.speech = { text, until: this.time + 2.2 + text.length * .09 }; this.fx({ type: 'say', id: e.id, text }); if (dist(e, this.player) < 24 && e.floor === this.player.floor) this.logs.push({ t: this.time, text: `${e.name}「${text}」`, kind: 'say' }); }
  later(s, fn) { this.timers.push({ at: this.time + s, fn, floor: this.player.floor }); }

  /** 周囲の心ある者へ出来事を届け、重要ならAIに判断を仰ぐ */
  percept(ev, extra = {}) {
    const hear = this.near(ev.x, ev.z, ev.radius ?? 15).filter((e) => e.mind && !e.dead && !e.down && e !== ev.actor && (e === ev.target || dist(e, ev) <= (ev.radius ?? 15)));
    if ((ev.type === 'speech' || ev.type === 'gesture') && !ev.target) hear.sort((a, b) => dist(a, ev) - dist(b, ev));
    let rank = 0;
    for (const e of hear) {
      if (e !== ev.target && !this.map.visible(ev.x, ev.z, e.x, e.z) && dist(e, ev) > 6 && !['speech', 'call'].includes(ev.type)) continue;
      const r = perceive(this, e, ev);
      let sal = r.sal;
      if (sal && (ev.type === 'speech' || ev.type === 'gesture') && !ev.target) sal *= Math.pow(.72, rank++) * (rank > 3 && !ev.interp.feats.threat && !ev.interp.feats.truce ? .4 : 1.35); // 不特定への発言は近い者から応じる
      if (sal > .3) this.requestAI(e, { type: r.trig, by: ev.actor.id, about: ev.target?.id ?? null, nov: r.nov, sal: Math.min(1, sal), ...extra });
    }
  }
  requestAI(me, trig) { return this.ai.request(this, me, trig); }

  // ───── 空間 ─────
  #rebuild() {
    this.ents = this.ents.filter((e) => !e.gone && e.floor === this.player.floor);
    this.grid.clear();
    for (const e of this.ents) { if (e.dead) continue; const k = ((e.x + 512) >> 3) * 1024 + ((e.z + 512) >> 3); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(e); }
  }
  /** 半径 r 近傍（余裕を持って返すので、正確な判定は呼び出し側） */
  near(x, z, r) {
    const out = [], x0 = (x - r + 512) >> 3, x1 = (x + r + 512) >> 3, z0 = (z - r + 512) >> 3, z1 = (z + r + 512) >> 3;
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const a = this.grid.get(i * 1024 + j); if (a) for (const e of a) if (!e.dead && Math.abs(e.x - x) <= r + 1 && Math.abs(e.z - z) <= r + 1) out.push(e); }
    return out;
  }
  nearestFoe(me, R, viewer) {
    let b = null, bd = R;
    for (const e of this.near(me.x, me.z, R)) { if (e === me || e === viewer || e.down || e.dead || e.hide > this.time) continue; const d = dist(me, e); if (d < bd && (isHostile(this, me, e) || (e.mind && isHostile(this, e, me) && !surrendered(e)))) { b = e; bd = d; } }
    return b;
  }
  areAllies(a, b) { if (a.kind === 'monster' && b.kind === 'monster') return spec(a).tribe === spec(b).tribe; if (b.kind === 'spirit') return b.owner === a.id; return (a.kind === 'player' && stanceOf(this, b, a.id) === 'ally') || (isHuman(a) && isHuman(b) && !isHostile(this, b, a)); }
  companions() { return this.ents.filter((e) => e.leader === 'player' && !e.dead && stanceOf(this, e, 'player') === 'ally'); }
  companionSlots() { return TUNING.COMPANION_CAP - this.companions().length; }

  /** 目的地へ一歩進む（直進できれば直進、無理ならA*） */
  steer(e, x, z, speed, dt, strafe) {
    if (speed <= 0) return;
    let tx = x, tz = z; const fly = e.flying, d = Math.hypot(x - e.x, z - e.z);
    if (d < .15) return;
    if (d > 1.5 && !strafe) {
      if (this.time > (e.losAt ?? 0)) { e.losAt = this.time + .35 + this.rng() * .15; e.los = d < 34 && this.map.walkable(e.x, e.z, x, z, Math.min(e.r, .7), fly); }
      if (!e.los) {
        const P = e.path;
        if ((!P || Math.hypot(P.gx - x, P.gz - z) > 3 || P.i >= P.pts.length || (e.stuck ?? 0) > .8) && this.time > (e.pathAt ?? 0) && this.pathBudget > 0) {
          this.pathBudget--; e.pathAt = this.time + .9 + this.rng() * .5; e.stuck = 0;
          e.path = { pts: this.map.findPath(e.x, e.z, x, z, e.kind === 'monster' ? 5000 : 26000, fly).points, i: 0, gx: x, gz: z };
        }
        const Q = e.path;
        if (Q && Q.i < Q.pts.length) { const q = Q.pts[Q.i]; if (Math.hypot(q.x - e.x, q.z - e.z) < 1.1) Q.i++; tx = q.x; tz = q.z; }
      } else e.path = null;
    }
    let dx = tx - e.x, dz = tz - e.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    for (const o of this.near(e.x, e.z, 1.5 + e.r)) if (o !== e) { const q = dist(o, e), m = o.r + e.r + .15; if (q < m && q > .01) { const k = (m - q) / m * 1.6; dx += (e.x - o.x) / q * k; dz += (e.z - o.z) / q * k; } }
    const ox = e.x, oz = e.z, step = Math.min(speed * dt, l + .2);
    this.map.move(e, dx * step, dz * step);
    const mv = Math.hypot(e.x - ox, e.z - oz); e.stuck = mv < step * .3 ? (e.stuck ?? 0) + dt : 0; e.moving = this.time;
    if (!strafe) e.yaw += clamp(angDiff(e.yaw, Math.atan2(dx, dz)), -9 * dt, 9 * dt);
  }

  // ───── 階層移動 ─────
  enterFloor(f, at) {
    const p = this.player, from = p.floor, comps = this.companions();
    for (const c of comps) if (c.kind === 'monster') { if (c.canSpeak) this.say(c, '俺はこの階層を離れられない。達者でな'); this.log(`${c.name}はこの階層に残った`, 'item'); }
    this.ai.reset();
    p.floor = f; p.map = this.mapOf(f); this.projs = []; this.zones = []; this.timers = []; this.drops = []; this.channel = null; p.lock = null; p.dash = p.leap = null; p.y = 0; p.fleeing = false;
    const q = this.map.poi[at] ?? this.map.pois[0], s = this.map.nearestOpen(q.x, q.z + (at === 'square' ? 6 : 0));
    p.x = p.px = s.x; p.z = p.pz = s.z; p.yaw = Math.atan2(-p.x, -p.z);
    this.ents = [p]; this.byId = new Map([[p.id, p]]);
    for (const c of comps) if (c.kind === 'npc' && !floorClosed(this, f)) { this.placeNpc(c, f, null); c.x = s.x + 1.5; c.z = s.z + 1.5; Object.assign(c, this.map.nearestOpen(c.x, c.z)); }
    for (const n of this.npcs) if (n.floor === f && !n.dead) { n.map = this.map; if (!comps.includes(n)) { n.act = null; if (!n.leader) n.plan = null; } this.#add(n); }
    const F = this.floors[f];
    if (F) for (const slot of this.map.spawnSlots) if ((F.slots[slot.id] ?? 0) <= this.time) this.#spawn(slot);
    this.#rebuild();
    this.fx({ type: 'floor', floor: f, from });
    if (f > (p.maxFloor ?? 0) && isMilestone(f)) { this.log(`節目の第${f}階層に到達した。来月からここで始められる`, 'great'); this.fx({ type: 'milestone', floor: f }); }
    if (f > 0) { p.maxFloor = Math.max(p.maxFloor ?? 0, f); p.found[f] ??= {}; p.explored[f] ??= []; }
    this.log(this.map.def.name, 'great');
  }
  #add(e) { e.px = e.x; e.pz = e.z; this.ents.push(e); this.byId.set(e.id, e); }
  #spawn(slot) { const m = this.#makeMonster(slot.species, slot.x, slot.z, this.map.floor, { slot: slot.id }); this.#add(m); return m; }
  spawnAt(species, x, z, extra) { const m = this.#makeMonster(species, x, z, this.player.floor, extra); this.#add(m); this.#rebuild(); return m; }
  placeNpc(n, f, poi) {
    const m = this.mapOf(f), q = poi ? m.poi[poi] ?? m.pois[0] : null;
    n.floor = f; n.map = m; n.path = null; n.goal2 = null; n.act = null; n.foe = null; n.scale = f;
    if (q) { const a = this.rng() * 6.28, s = m.nearestOpen(q.x + Math.cos(a) * 5, q.z + Math.sin(a) * 5); n.x = n.px = s.x; n.z = n.pz = s.z; n.home = { ...s }; if (!n.leader) n.plan = null; }
    if (n.adventurer && f > 0) { const k = 1 + .75 * (f - 1), h = n.hp / n.maxHp, d = n.def0; n.maxHp = Math.round(d.hp * k); n.hp = n.maxHp * h; n.atk = d.atk * k; n.def = d.def * k; }
    if (f === this.player.floor && !this.byId.has(n.id) && !n.dead) this.#add(n); else if (f !== this.player.floor && this.byId.has(n.id)) { this.byId.delete(n.id); this.ents = this.ents.filter((e) => e !== n); }
  }
  reviveNpc(n) { n.dead = false; n.gone = false; n.down = 0; n.backAt = 0; n.hp = n.maxHp; n.plan = null; n.kneel = false; n.st = {}; if (n.town && this.player.floor === 0 && !this.byId.has(n.id)) { n.x = n.home.x; n.z = n.home.z; this.#add(n); } }
  rescue(n, by) { n.down = 0; n.hp = n.maxHp * .45; n.st = {}; this.log(`${by.name}が${n.name}を助け起こした`, 'good'); this.percept({ type: 'rescue', actor: by, target: n, x: n.x, z: n.z, radius: 15, tags: { help: 1 } }); }
  summon(src, fx) {
    const own = src.kind === 'player';
    for (let i = 0; i < fx.n; i++) {
      const a = i / fx.n * 6.28 + this.rng(), q = this.map.nearestOpen(src.x + Math.cos(a) * 2.5, src.z + Math.sin(a) * 2.5);
      const m = this.#makeMonster(fx.species, q.x, q.z, src.floor, own ? { kind: 'spirit', owner: src.id, dieAt: this.time + fx.dur, mind: null, name: '霊' } : { summoned: true });
      if (own) { m.atk = src.atk * .75 * (1 + (src.mods.allyAtk ?? 0)) * (fx.power ?? 1); m.maxHp = m.hp = src.maxHp * .7; m.spd = 6.2; m.def = src.def; }
      else { m.foe = src.foe; if (src.foe) setStance(this, m, src.foe, 'enemy', 60); }
      this.#add(m); this.fx({ type: 'nova', x: q.x, z: q.z, r: 1.5, kind: 'mist' });
    }
    this.#rebuild();
  }

  // ───── 戦闘の結果 ─────
  onDamage(src, tgt, real, before, o) {
    if (!src || tgt === src) return;
    const p = this.player;
    if (src.leader === 'player' || src === p) p.combatAt = this.time;
    if (!tgt.mind) return;
    if (o.dot) { if (tgt.hp > 0) { const q = onHurt(this, tgt, null, real / tgt.maxHp, before); if (q) this.requestAI(tgt, { type: q.trig, by: src.id, sal: q.sal }); } return; }
    // 態度を変えるべき攻撃（人・停戦中・降伏者・中立者への先制）は出来事として周囲にも伝える
    const st = stanceOf(this, tgt, src.id), yielding = surrendered(tgt), human = isHuman(src) && isHuman(tgt);
    const betray = st === 'ally' || st === 'truce' && this.time - tgt.mind.stance[src.id].since > .8 || yielding || (human && st !== 'enemy');
    const first = betray || (st !== 'enemy' && !isHostile(this, tgt, src) && this.time - (tgt.provokedAt ?? -99) > 20);
    if (yielding) { tgt.kneel = false; tgt.plan = null; tgt.cruelty = this.time; }
    if (first) {
      tgt.provokedAt = this.time; if (tgt.leader === src.id) dismiss(this, tgt); if (tgt.plan && !['flee'].includes(tgt.plan.type)) tgt.plan = null;
      this.percept({ type: 'attack', actor: src, target: tgt, betray, x: tgt.x, z: tgt.z, radius: betray ? 20 : 10, tags: { harm: 1 } });
    }
    const q = onHurt(this, tgt, src, real / tgt.maxHp, before);
    if (tgt.hp > 0 && q && !first) this.requestAI(tgt, { type: q.trig, by: src.id, sal: q.sal });
    if (tgt.plan && ['truce', 'observe', 'talk', 'wait', 'leave', 'take', 'trade', 'lead', 'demand'].includes(tgt.plan.type)) endPlan(this, tgt, false);
  }
  onDeath(e, killer) {
    const p = this.player;
    if (e === p) return this.#playerDown(killer);
    if (e.kind === 'spirit') { e.dead = e.gone = true; return; }
    if (e.kind === 'npc') {
      e.hp = 0; e.act = e.plan = null; dismiss(this, e); e.channel = null;
      if (killer && isHuman(killer)) { e.dead = true; e.backAt = this.time + TUNING.DAY_SECONDS * (e.town ? 1 : 20); this.fx({ type: 'death', id: e.id, x: e.x, z: e.z }); this.log(`${e.name}を手にかけた…`, 'warn'); if (killer === p) { p.gold += e.gold; e.gold = 0; p.crimes = (p.crimes ?? 0) + 1; } this.percept({ type: 'death', actor: killer, target: e, x: e.x, z: e.z, radius: 26, tags: { harm: 1 } }); }
      else { e.down = 30; e.st = {}; this.log(`${e.name}が倒れた！　30秒以内なら助け起こせる`, 'warn'); this.fx({ type: 'down', id: e.id }); if (killer?.mind) endPlan(this, killer, false); }
      return;
    }
    e.dead = true; e.deadAt = this.time; e.act = e.plan = null; e.leader = null; this.stats.kills++;
    const F = this.floors[e.floor];
    if (e.slot && F) F.slots[e.slot] = this.time + SPEC.RESPAWN_HOURS * HOUR();
    this.fx({ type: 'death', id: e.id, x: e.x, z: e.z, species: e.species, boss: e.boss });
    if (!e.summoned) e.result = rewardKill(this, e);
    if (e.boss) this.log(`${e.name}を討伐した！`, 'great');
    if (e.stolenItem) this.dropItem(e.stolenItem, e.x, e.z, null);
    if (killer) this.percept({ type: 'death', actor: killer, target: e, cruel: this.time - (e.cruelty ?? -99) < 12, x: e.x, z: e.z, radius: 16, tags: { harm: 1 } });
  }
  #playerDown(killer) {
    const p = this.player; p.dead = true; p.hp = 0; p.deadAt = this.time; this.stats.deaths++; this.channel = null;
    this.fx({ type: 'playerDeath', by: killer?.name ?? '毒' });
    this.log(`${killer ? killer.name + 'に' : ''}倒された…`, 'warn');
    if (killer?.species && SPECIES[killer.species]) { const b = (p.bestiary[killer.species] ??= { kills: 0, first: false, seen: true }); b.learn = Math.min(TUNING.LEARN_MAX, (b.learn ?? 0) + 1); this.log(`${killer.name}の動きを見切り始めた（受けるダメージ −${Math.round(b.learn * TUNING.LEARN_STEP * 100)}%）`, 'good'); }
  }
  /** 戦闘不能 → 同じ階層の入口で復帰（街へは戻れない。閉鎖時のみ帰還という確定仕様を守る） */
  respawn() {
    const p = this.player; if (!p.dead) return;
    const lost = Math.round(p.gold * TUNING.DEATH_GOLD_LOSS), f = p.floor;
    p.gold -= lost; p.dead = false; p.hp = p.maxHp * .7; p.stamina = 100; p.st = {}; p.shield = null; p.inv = 2; p.foes = {}; p.sheathed = false;
    skipTime(this, f > 0 ? TUNING.DEATH_HOURS * HOUR() : 0);
    const boss = this.ents.find((e) => e.boss && !e.dead), wound = boss ? (1 - boss.hp / boss.maxHp) * TUNING.BOSS_WOUND : 0;
    if (p.floor === f) {
      this.enterFloor(f, f ? 'entry' : 'square');
      const b = wound > .02 && this.ents.find((e) => e.boss && !e.dead && e.species === boss.species);
      if (b) { b.woundCap = 1 - wound; b.hp = b.maxHp * b.woundCap; for (const k in boss.contrib) b.contrib[k] = boss.contrib[k] * TUNING.BOSS_WOUND; this.log(`${b.name}の傷は癒えきっていない（残り${Math.round(b.hp / b.maxHp * 100)}%）`, 'good'); }
    }
    this.log(`入口で目を覚ました（所持金 −${lost}G${f ? '、4時間経過' : ''}）`, 'warn');
  }

  // ───── 毎刻みの進行 ─────
  step(dt = STEP, cmd = P0) {
    if (this.player.dead) { this.time += 0; return; }
    this.time += dt; this.pathBudget = 5;
    this.#rebuild();
    for (const e of this.ents) { e.px = e.x; e.pz = e.z; e.py = e.y; }
    if (this.timers.length) { const due = this.timers.filter((t) => t.at <= this.time); if (due.length) { this.timers = this.timers.filter((t) => t.at > this.time); for (const t of due) t.fn(); } }
    this.#tickPlayer(cmd, dt);
    const p = this.player;
    for (const e of this.ents) {
      if (e === p || e.dead) { if (e.dead && e.kind !== 'npc' && this.time - (e.deadAt ?? 0) > 1.2) e.gone = true; if (e.dead && e.kind === 'npc') e.gone = true; continue; }
      const far = dist(e, p);
      // 遠方のモンスターは低頻度で更新（負荷対策）。交戦中は対象外
      let d = dt;
      if (e.kind === 'monster' && far > 55 && this.time - Math.max(e.hurtAt, e.fightAt ?? -99) > 4 && !e.plan) { e.sleep = (e.sleep ?? this.rng()) + dt; if (e.sleep < .5) continue; d = Math.min(e.sleep, .5); e.sleep = 0; }
      tickStatus(this, e, d); if (e.dead) continue;
      if (tickMotion(this, e, d)) continue;
      if (e.kind === 'monster') unstack(this, e, d);
      if (e.kind === 'monster') tickMonster(this, e, d); else if (e.kind === 'npc') tickNpc(this, e, d); else this.#tickSpirit(e, d);
      if (this.player.dead || p.floor !== e.floor && e.kind !== 'npc') break;
    }
    if (!this.player.dead) { tickProjectiles(this, dt); this.ai.tick(this); }
    const f = p.floor; tickSeason(this); if (p.floor !== f) return;
    tickPending(this);
    if ((this.acc = (this.acc ?? 0) + dt) > 1) { this.acc = 0; this.#slow(); }
  }
  #tickSpirit(e, dt) {
    if (this.time > e.dieAt) { e.dead = e.gone = true; this.fx({ type: 'nova', x: e.x, z: e.z, r: 1.2, kind: 'mist' }); return; }
    const o = this.get(e.owner); let t = o.lastFoe && this.get(o.lastFoe);
    if (!t || t.dead || t.kind !== 'monster' || dist(t, o) > 18 || !canStrike(this, o, t)) t = this.nearestFoe(o, 13);
    if (t && t.kind === 'monster') { e.act ??= null; this.#fight(e, t, dt); } else if (dist(e, o) > 3) this.steer(e, o.x, o.z, e.spd, dt);
  }
  #fight(e, t, dt) { fightTickRef(this, e, t, dt); }
  #slow() {
    const p = this.player, F = this.floors[p.floor];
    if (F) {
      for (const s of this.map.spawnSlots) if (F.slots[s.id] && F.slots[s.id] <= this.time && dist(s, p) > 28) { delete F.slots[s.id]; this.#spawn(s); }
      const G = 10, cx = Math.floor((p.x + 160) / G), cz = Math.floor((p.z + 160) / G), ex = p.explored[p.floor] ??= [];
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const k = (cz + j) * 32 + cx + i; if (cx + i >= 0 && cz + j >= 0 && cx + i < 32 && cz + j < 32 && !ex.includes(k)) ex.push(k); }
      for (const q of this.map.pois) if (!p.found[p.floor]?.[q.id] && dist(q, p) < q.r + 5) { (p.found[p.floor] ??= {})[q.id] = 1; this.log(`「${q.name}」を発見`, 'item'); this.fx({ type: 'discover', name: q.name }); }
    }
    for (const id in p.foes) if (p.foes[id] < this.time) delete p.foes[id];
    for (const m of this.near(p.x, p.z, 16)) if (m.kind === 'monster') (p.bestiary[m.species] ??= { kills: 0, first: false }).seen = true;
    for (const k in this.tribes) { const t = this.tribes[k]; t.anger *= .9985; t.fear *= .9985; }
    for (const n of this.npcs) for (const id in n.mind.rel) { const r = n.mind.rel[id]; r.fear *= .998; if (r.anger < .5) r.anger *= .995; }
  }

  // ───── プレイヤー ─────
  #tickPlayer(c, dt) {
    const p = this.player, B = TUNING.PLAYER;
    tickStatus(this, p, dt); if (p.dead) return;
    const calm = this.time - Math.max(p.combatAt ?? -99, p.hurtAt) > 6;
    let regen = p.mods.regen + (calm ? .012 : 0);
    p.resting = p.floor === 0 || (calm && this.map.pois.some((q) => q.kind === 'camp' && dist(q, p) < 6)); if (p.resting) regen += .06;
    heal(this, null, p, p.maxHp * regen * dt, true);
    const mag = Math.min(1, Math.hypot(c.mx ?? 0, c.mz ?? 0)), moving = mag > .1;
    if (p.st.stun) { p.dash = p.leap = null; return; }
    if (p.roll) { p.roll.t -= dt; this.map.move(p, p.roll.x * 13 * dt, p.roll.z * 13 * dt); if (p.roll.t <= 0) p.roll = null; return; }
    if (tickMotion(this, p, dt)) return;
    p.stamina = Math.min(B.stamina, p.stamina + B.staminaRegen * dt * (moving ? .8 : 1.2));
    if (c.dodge) { const cost = B.dodgeCost * (1 - p.mods.dodge); if (p.stamina >= cost) { p.stamina -= cost; const a = moving ? Math.atan2(c.mx, c.mz) : p.yaw + Math.PI; p.roll = { t: .28, x: Math.sin(a), z: Math.cos(a) }; if (moving) p.yaw = a; p.inv = Math.max(p.inv, .36); this.channel = null; this.fx({ type: 'dodge', id: p.id }); return; } }
    if (c.skill != null) this.castSkill(c.skill, c.aim);
    if (c.attack) this.#attack(c.aim);
    const slow = p.atkReady - this.time > B.attackInterval * .45 ? .35 : 1;
    if (moving) {
      const s = stat(p, 'spd') * slow * mag, a = Math.atan2(c.mx, c.mz); this.map.move(p, c.mx / Math.max(1, Math.hypot(c.mx, c.mz)) * s * dt, c.mz / Math.max(1, Math.hypot(c.mx, c.mz)) * s * dt);
      p.moving = this.time; if (slow === 1) p.yaw += clamp(angDiff(p.yaw, a), -14 * dt, 14 * dt);
      if (this.channel) { this.channel = null; this.log('移動したため作業を中断した'); }
    }
    const nf = this.nearestFoe(p, 14); p.fleeing = !!nf && moving && Math.abs(angDiff(p.yaw, yawTo(nf, p))) < .9 && this.time - (p.atkAt ?? -9) > 2.5;
    if (this.channel) this.#tickChannel(dt);
  }
  target() { const p = this.player, t = p.lock && this.get(p.lock); return t && !t.dead && dist(t, p) < 30 ? t : null; }
  #aimAt(range) {
    const p = this.player, L = this.target();
    if (L && canStrike(this, p, L) && dist(L, p) - L.r < range * 1.6) return L;
    let b = null, bs = 1e9;
    for (const e of this.near(p.x, p.z, range)) if (e !== p && canStrike(this, p, e) && dist(e, p) - e.r < range) { const s = dist(e, p) + Math.abs(angDiff(p.yaw, yawTo(p, e))) * 1.4 + (isHostile(this, e, p) ? 0 : 3); if (s < bs) { bs = s; b = e; } }
    return b;
  }
  #attack(aim) {
    const p = this.player, B = TUNING.PLAYER; if (this.time < p.atkReady) return;
    p.sheathed = false; this.channel = null;
    const t = this.#aimAt(B.reach + 2); if (t) p.yaw = yawTo(p, t); else if (aim != null) p.yaw = aim;
    p.combo = this.time - (p.atkAt ?? -9) < .9 ? (p.combo + 1) % 3 : 0; p.atkAt = this.time; p.atkReady = this.time + B.attackInterval * (p.combo === 2 ? 1.35 : 1);
    if (t && dist(t, p) > B.reach) { const d = Math.min(1.6, dist(t, p) - B.reach + .6); this.map.move(p, Math.sin(p.yaw) * d, Math.cos(p.yaw) * d); }
    this.fx({ type: 'swing', id: p.id, combo: p.combo });
    const mult = (p.combo === 2 ? 1.6 : 1) * (1 + p.mods.basic), yaw = p.yaw;
    this.later(.09, () => { if (!p.dead) cast(this, p, { kind: 'melee', range: B.reach, arc: B.arc, mult, kb: p.combo === 2 ? 1.8 : .25 }, { yaw }); });
  }
  castSkill(i, aim) {
    const p = this.player, s = p.skills[i]; if (!s || this.time < s.ready || p.dead || p.st.stun) return false;
    const fx = structuredClone(s.fx), k = s.power * (1 + p.mods.skill); if (fx.mult) fx.mult *= k; if (fx.pct) fx.pct *= Math.min(1.6, s.power); if (fx.kind === 'summon') fx.power = k;
    const reach = { cone: 4, charge: fx.dist, leap: fx.range, proj: fx.range, pull: fx.range }[fx.kind], t = reach ? this.#aimAt(reach) : null;
    if (t) p.yaw = yawTo(p, t); else if (aim != null) p.yaw = aim;
    s.ready = this.time + s.cd * (1 - p.mods.cdr); p.sheathed = false; this.channel = null; p.atkAt = this.time;
    this.fx({ type: 'skill', id: p.id, skill: s.id, name: s.name });
    cast(this, p, fx, { yaw: p.yaw, target: t?.id, dist: t ? dist(t, p) : undefined });
    return true;
  }

  // ───── 調べる・使う ─────
  interactable() {
    const p = this.player, f = p.floor, F = this.floors[f], c = [];
    const add = (o, x, z, r, label, kind) => { const d = Math.hypot(x - p.x, z - p.z); if (d < r) c.push({ d, label, kind, o }); };
    for (const n of this.ents) if (n.kind === 'npc' && !n.dead) n.down ? add(n, n.x, n.z, 3, `${n.name}を助け起こす（回復薬）`, 'rescue') : add(n, n.x, n.z, 3.2, n.shop || n.merchant ? `${n.name}（${n.job}）と話す・取引` : `${n.name}と話す`, 'talk');
    for (const d of this.drops) add(d, d.x, d.z, 2, `${d.name}を拾う`, 'pick');
    if (f === 0) { const g = this.map.poi.gate; add(g, g.x, g.z, 6, gateClosed(this) ? 'ダンジョン門（今月は閉鎖済み）' : 'ダンジョンへ入る（閉鎖まで街には戻れない）', 'gate'); }
    if (F) {
      for (const q of this.map.pois) if (q.kind === 'seal' && !F.seals[q.id]) add(q, q.x, q.z, 3.4, `${q.name}を起動`, 'seal');
      for (const h of this.map.chests) if (!F.chests[h.id]) add(h, h.x, h.z, 2.6, '宝箱を開ける', 'chest');
      for (const q of this.map.pois) if (q.kind === 'camp') add(q, q.x, q.z, 3.2, '野営地で武具を鍛える・調合する', 'camp');
      const q = this.map.poi.portal; add(q, q.x, q.z, 3.8, F.portal ? (f < SPEC.IMPLEMENTED_FLOORS ? `第${f + 1}階層へ進む` : 'ポータル（第四階層は準備中）') : sealsDone(this, f) < sealsNeeded(this, f) ? `封印されている（${sealsDone(this, f)}/${sealsNeeded(this, f)}）` : 'ポータルを開放する', 'portal');
      if (f > this.startFloor) { const e = this.map.poi.entry; add(e, e.x, e.z, 3, floorClosed(this, f - 1) ? `第${f - 1}階層は閉鎖済み` : `第${f - 1}階層へ戻る`, 'back'); }
    }
    return c.sort((a, b) => a.d - b.d || 0)[0] ?? null;
  }
  interact() {
    const p = this.player; if (p.dead) return null;
    if (this.channel) { this.channel = null; return null; }
    const i = this.interactable(); if (!i) return null;
    const f = p.floor, F = this.floors[f];
    switch (i.kind) {
      case 'gate': if (gateClosed(this)) this.log('今月の門は閉まっている。宿で次の開催を待とう', 'warn'); else if (startFloors(this).length > 1) this.fx({ type: 'chooseStart' }); else enterDungeon(this, 1); break;
      case 'seal': this.channel = { kind: 'seal', id: i.o.id, t: 0, need: TUNING.SEAL_CHANNEL, label: '封印碑を起動中' }; break;
      case 'camp': this.fx({ type: 'openShop', id: 'camp' }); break;
      case 'chest': this.#openChest(i.o); break;
      case 'pick': p.items[i.o.item]++; this.drops = this.drops.filter((d) => d !== i.o); this.log(`${i.o.name}を拾った`, 'item'); break;
      case 'rescue': if (p.items.potion > 0) { p.items.potion--; this.rescue(i.o, p); } else this.channel = { kind: 'rescue', id: i.o.id, t: 0, need: 4, label: '応急手当て中' }; break;
      case 'portal':
        if (F.portal) { const r = usePortal(this, p); if (r === 'unimplemented') this.log('第四階層は準備中。閉鎖まで魂集めや探索を続けられる', 'item'); if (r === 'nextClosed') this.log('次の階層はすでに閉鎖されている', 'warn'); }
        else if (sealsDone(this, f) < sealsNeeded(this, f)) this.log('3つの封印碑をすべて起動すると開放できる', 'warn');
        else this.channel = { kind: 'portal', t: 0, need: TUNING.PORTAL_CHANNEL, label: 'ポータル開放中（攻撃されると中断）' };
        break;
      case 'back': if (!floorClosed(this, f - 1)) this.enterFloor(f - 1, 'portal'); break;
    }
    return i;
  }
  #tickChannel(dt) {
    const c = this.channel, p = this.player; c.t += dt; if (c.t < c.need) return;
    this.channel = null;
    if (c.kind === 'seal') activateSeal(this, p.floor, c.id, p); else if (c.kind === 'portal') openPortal(this, p.floor, p); else if (c.kind === 'rescue') { const n = this.get(c.id); if (n?.down) this.rescue(n, p); }
  }
  #openChest(h) {
    const p = this.player, f = p.floor; this.floors[f].chests[h.id] = 1;
    const g = Math.round(this.rng.range(18, 34) * f); p.gold += g; const got = [`${g}G`];
    const r = this.rng(), it = r < .5 ? 'potion' : r < .75 ? 'meat' : 'smoke'; p.items[it]++; got.push(ITEMS[it].name);
    this.fx({ type: 'chest', id: h.id }); this.log(`宝箱：${got.join('、')}`, 'item');
  }
  useItem(id) {
    const p = this.player; if (p.dead || !(p.items[id] > 0)) return false;
    if (id === 'smoke') { p.items.smoke--; p.hide = this.time + 3; this.fx({ type: 'nova', x: p.x, z: p.z, r: 5, kind: 'mist' }); for (const e of this.near(p.x, p.z, 8)) if (e.kind === 'monster' && isHostile(this, e, p)) { e.foe = null; e.act = null; } this.percept({ type: 'odd', actor: p, target: null, x: p.x, z: p.z, radius: 12, tags: { odd: .6 } }); return true; }
    if (p.hp >= p.maxHp) { this.log('HPは満タンだ'); return false; }
    p.items[id]--; heal(this, p, p, p.maxHp * (id === 'potion' ? .45 : .12)); return true;
  }
  dropItem(id, x, z, from) { const d = { id: this.nid('d'), item: id, name: ITEMS[id].name, x, z, from, t: this.time, floor: this.player.floor }; this.drops.push(d); return d; }
  /** 前方へ投げる・置く。獣なら寄ってくるかもしれない */
  throwItem(id) {
    const p = this.player; if (!(p.items[id] > 0) || id === 'smoke') return id === 'smoke' ? this.useItem(id) : false;
    p.items[id]--; const L = this.target(), d = L ? Math.max(1.5, Math.min(9, dist(L, p) - 1)) : 4, a = L ? yawTo(p, L) : p.yaw;
    let x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d; ({ x, z } = this.map.nearestOpen(x, z));
    const it = this.dropItem(id, x, z, p.id); this.fx({ type: 'throw', id: p.id, x, z });
    for (const e of this.near(x, z, 13)) if (e.mind && !e.dead && !e.down && e !== p) this.requestAI(e, { type: 'item_dropped', by: p.id, sal: dist(e, it) < 8 ? .7 : .45, about: it.id });
    return true;
  }
  /** 相手に直接差し出す：item または gold */
  offer(targetId, what) {
    const p = this.player, t = this.get(targetId); if (!t || t.dead || dist(t, p) > 7) { this.log('相手が遠すぎる'); return false; }
    if (what.gold) {
      const g = Math.min(p.gold, Math.round(what.gold)); if (!(g > 0)) return false; p.gold -= g; t.gold = (t.gold ?? 0) + g; this.log(`${t.name}に${g}Gを渡した`, 'item');
      if (t.plan?.type === 'demand') { if (g >= t.plan.gold * .8) t.plan.paid = true; return true; }
      this.percept({ type: 'gift', actor: p, target: t, x: t.x, z: t.z, radius: 12, tags: { help: clamp(.25 + g / 80) * (t.canSpeak ? 1 : .1) } }); return true;
    }
    if (!(p.items[what.item] > 0)) return false; p.items[what.item]--;
    if (what.item === 'potion') { if (t.down) { this.rescue(t, p); return true; } heal(this, p, t, t.maxHp * .45); this.log(`${t.name}の傷を癒した`, 'item'); this.percept({ type: 'heal', actor: p, target: t, x: t.x, z: t.z, radius: 14, tags: { help: t.hp / t.maxHp < .7 ? .9 : .6 } }); return true; }
    if (t.items) t.items[what.item] = (t.items[what.item] ?? 0) + 1;
    const likes = what.item === 'meat' ? (t.canSpeak ? .4 : spec(t)?.construct || !t.beast ? .3 : .85) : .3;
    this.log(`${t.name}に${ITEMS[what.item].name}を差し出した`, 'item'); this.percept({ type: 'gift', actor: p, target: t, x: t.x, z: t.z, radius: 12, tags: { help: likes } }); return true;
  }
  express(text, o = {}) { return playerExpress(this, text, { target: this.player.lock, ...o }); }
  toggleSheath() {
    const p = this.player; p.sheathed = !p.sheathed; p.foes = {}; this.log(p.sheathed ? '武器を収めた' : '武器を構えた');
    if (p.sheathed) { p.pose = { act: 'disarm', until: this.time + 1 }; this.percept({ type: 'gesture', actor: p, target: this.target(), x: p.x, z: p.z, radius: 13, interp: { act: 'disarm', feats: { truce: .6 }, text: '武器を収めた' }, tags: { truce: .6 } }, { feats: { truce: .6 }, act: 'disarm', text: '（武器を収めた）' }); }
  }
  /** 雄叫び：威嚇。人や停戦中の相手に向ければ「敵意の宣言」になり、以後攻撃が当たる */
  menace() {
    const p = this.player, L = this.target(); if (this.time < (p.shoutReady ?? 0)) return false; p.shoutReady = this.time + 8; p.sheathed = false;
    if (L && (L.kind === 'npc' || stanceOf(this, L, p.id))) { p.foes[L.id] = this.time + 40; this.log(`${L.name}に武器を向けた。攻撃が当たるようになる`, 'warn'); }
    this.fx({ type: 'shout', id: p.id });
    for (const e of this.near(p.x, p.z, 10)) if (e.kind === 'monster' && isHostile(this, e, p) && dist(e, p) < 10 && !e.boss) { const k = clamp(.35 + p.level * .08 - e.mind.traits.brave * .4 + e.mind.emo.fear * .4 - spec(e).grade * .05); e.mind.emo.fear = clamp(e.mind.emo.fear + .2 + k * .4); if (this.rng() < k) applyStatus(this, p, e, { type: 'fear', dur: 1.6, power: 1 }, 0); }
    this.percept({ type: 'gesture', actor: p, target: L, x: p.x, z: p.z, radius: 12, interp: { act: 'menace', feats: { threat: .8, loud: .5 }, text: '雄叫びを上げて威嚇した' }, tags: { threat: .8 } }, { feats: { threat: .8 }, act: 'menace', text: '（雄叫びを上げて威嚇した）' });
    return true;
  }
  cycleLock(dir = 1) {
    const p = this.player, c = this.near(p.x, p.z, 22).filter((e) => e !== p && e.kind !== 'spirit' && !e.dead && dist(e, p) < 22 && this.map.visible(p.x, p.z, e.x, e.z)).sort((a, b) => dist(a, p) - dist(b, p));
    if (!c.length) { p.lock = null; return null; }
    const i = c.findIndex((e) => e.id === p.lock); p.lock = c[i < 0 ? 0 : (i + dir + c.length) % c.length].id; return p.lock;
  }

  // ───── 街・取引 ─────
  priceOf(kind, npc) {
    const p = this.player, r = npc?.mind.rel.player ?? { trust: 0, anger: 0 }, k = clamp(1 - r.trust * .25 + r.anger * .5, .7, 1.8) * (npc?.merchant ? 1.25 : 1);
    if (ITEMS[kind]) return Math.round(ITEMS[kind].price * k);
    return p[kind] >= GEAR_MAX ? null : Math.round(PRICE[kind](p[kind]) * k);
  }
  buy(kind, npcId) {
    const p = this.player, camp = npcId === 'camp', n = camp ? { mind: { rel: {} }, gold: 0 } : this.get(npcId); if (camp ? !this.atCamp() : !n || n.dead || dist(n, p) > 8) return false;
    if (!camp && (n.mind.rel.player?.anger ?? 0) > .6 || !camp && stanceOf(this, n, 'player') === 'enemy') { this.say(n, 'あんたに売る物はないよ'); return false; }
    const c = this.priceOf(kind, n); if (c == null || p.gold < c) { this.log(c == null ? 'これ以上は強化できない' : '金が足りない', 'warn'); return false; }
    p.gold -= c; n.gold += c; if (ITEMS[kind]) { p.items[kind]++; this.log(`${ITEMS[kind].name}を買った（${c}G）`, 'item'); } else { p[kind]++; derive(p); this.log(`${kind === 'weapon' ? '武器' : '防具'}を +${p[kind]} に強化した`, 'good'); }
    if (!camp) adjust(n, 'player', { trust: .02 }); return true;
  }
  /** 野営地：街に戻れない迷宮内での補給と強化の拠点 */
  atCamp() { const p = this.player; return p.floor > 0 && this.map.pois.some((q) => q.kind === 'camp' && dist(q, p) < 5.5); }
  /** 宿：翌朝まで / 次の開催まで。街でのみ可能 */
  rest(mode) {
    const p = this.player; if (p.floor !== 0) return false;
    p.hp = p.maxHp; const day = TUNING.DAY_SECONDS;
    if (mode === 'month') { const m = this.month; skipTime(this, this.monthStart + TUNING.MONTH_DAYS * day - this.time + 1); if (this.month === m) newMonth(this); }
    else { const t = (this.time - this.monthStart) % day; skipTime(this, day - t + day * .25 > day ? day - t + day * .25 : day); }
    this.enterFloor(0, 'square'); this.log('ゆっくり休んだ', 'good'); return true;
  }
  contribution(m) { return contributionShare(m, 'player'); }
  tribe(t) { return tribeMood(this, t); }
  get days() { return elapsedDays(this); }
}
function jitter(T, rng) { const o = {}; for (const k in T) o[k] = clamp(T[k] + (rng() - .5) * .24); return o; }

import { fightTick as fightTickRef } from './combat.js';
export { dealDamage, heal, derive, isHostile, stanceOf };
