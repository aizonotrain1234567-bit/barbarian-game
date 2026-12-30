// 自動プレイヤー。人間の操作（移動・攻撃・回避・会話・購入）だけを使い、内部状態は書き換えない。
import { World } from '../src/core/world.js';
import { SPECIES, SPECIES_BY_FLOOR } from '../src/data/species.js';
import { SPEC, TUNING } from '../src/core/config.js';
import { dist, mulberry32, yawTo } from '../src/core/rng.js';
import { sealsDone, sealsNeeded, floorClosed } from '../src/core/season.js';
import { canStrike, isHostile, stanceOf, surrendered } from '../src/core/relations.js';

export const POLICIES = {
  balanced: { hunt: true, talk: .15, skill: .55, desc: '探索しつつ全種を狩る' },
  rusher: { hunt: false, talk: 0, skill: .55, desc: 'ポータルへ直行' },
  farmer: { hunt: true, farm: 14, talk: 0, skill: .55, desc: '同じ種を狩って魂を集める' },
  diplomat: { hunt: true, talk: 1, skill: .45, mercy: true, party: true, desc: '話し、見逃し、仲間を集める' },
  novice: { hunt: true, talk: .1, skill: .12, desc: '回避が苦手な初心者' },
  chaos: { hunt: true, talk: 1, skill: .4, chaos: true, desc: '突飛な発言と行動を繰り返す' },
};
const ODD = ['突然歌い出す', '四つん這いで鳴き真似をする', '死んだふりをする', '地面に絵を描く', '剣を空に掲げて祈る', '無言でじっと見つめる'];
const SAY = ['バナナは好きか？', '俺は実は神だ', '後ろに竜がいるぞ！', '降参しろ！', '仲間にならないか？', '金をよこせ', 'ごめん、間違えた', 'お前の母ちゃんは元気か', '今日の天気は最高だな', '助けて！', 'ポータルはどこ？', 'asdfgh', '！！！', 'ここで一緒に暮らそう'];

export class Bot {
  constructor(seed, policy = 'balanced', opts = {}) {
    this.w = new World({ seed, director: opts.director }); this.pol = POLICIES[policy]; this.rng = mulberry32(seed * 77 + 5);
    this.m = { floorAt: {}, levelAt: {}, soulsAt: {}, deaths: {}, fights: 0, ttk: [], idle: 0, walk: 0, fight: 0, portalFirst: {}, acts: {}, spoken: 0, buys: 0 }; this.path = null; this.used = 0;
  }
  goto(x, z, near = 1.5) {
    const p = this.w.player, d = Math.hypot(x - p.x, z - p.z); if (d < near) return null;
    if (!this.path || Math.hypot(this.path.gx - x, this.path.gz - z) > 2 || this.path.i >= this.path.pts.length || this.stuck > 1) { this.path = { pts: this.w.map.findPath(p.x, p.z, x, z).points, i: 0, gx: x, gz: z }; if (this.stuck > 1) this.jig = 12; this.stuck = 0; }
    const q = this.path.pts[this.path.i] ?? { x, z }; if (Math.hypot(q.x - p.x, q.z - p.z) < 1) this.path.i++;
    const moved = Math.hypot(p.x - (this.lx ?? 0), p.z - (this.lz ?? 0)); this.stuck = moved < .02 ? (this.stuck ?? 0) + 1 / 30 : 0; this.lx = p.x; this.lz = p.z;
    if (this.jig > 0) { this.jig--; const a = this.rng() * 6.28; return { mx: Math.sin(a), mz: Math.cos(a) }; }
    const a = yawTo(p, q); return { mx: Math.sin(a), mz: Math.cos(a) };
  }
  goals() {
    const w = this.w, p = w.player, f = p.floor, F = w.floors[f], P = w.map.poi, L = [];
    const todo = SPECIES_BY_FLOOR(f).filter((s) => !p.bestiary[s.id]?.first || (this.pol.farm && !s.boss && p.bestiary[s.id].kills < this.pol.farm * (f === 3 ? 1.5 : 1)));
    const strongEnough = (s) => s.grade <= f + p.level + (s.boss ? -1 : 0) || w.days > SPEC.closeDay(f) - 2.2;
    if (this.pol.hunt) for (const s of todo) if (!s.boss && strongEnough(s)) { const sl = w.map.spawnSlots.filter((x) => x.species === s.id && !((F.slots[x.id] ?? 0) > w.time)).sort((a, b) => dist(a, p) - dist(b, p))[0]; if (sl) L.push({ kind: 'hunt', species: s.id, x: sl.x, z: sl.z }); }
    const cost = Math.min(w.priceOf('weapon') ?? 1e9, w.priceOf('armor') ?? 1e9);
    if (p.gold > cost * 1.3 && p.gold > 60 || (p.items.potion < 1 && p.gold > 30)) for (const id of ['camp', 'camp2']) L.push({ kind: 'camp', x: P[id].x, z: P[id].z, bias: -60 });
    for (const id in F.seals) if (!F.seals[id]) L.push({ kind: 'seal', x: P[id].x, z: P[id].z });
    for (const c of w.map.chests) if (!F.chests[c.id] && dist(c, p) < 40) L.push({ kind: 'chest', x: c.x, z: c.z });
    if (!L.length) {
      const boss = SPECIES_BY_FLOOR(f).find((s) => s.boss);
      if (!p.bestiary[boss.id]?.first && this.pol.hunt || !F.portal) L.push({ kind: 'portal', x: P.portal.x, z: P.portal.z });
      else if (f < 3 && !floorClosed(w, f + 1)) L.push({ kind: 'pass', x: P.portal.x, z: P.portal.z });
      else { const sl = w.map.spawnSlots.filter((x) => !((F.slots[x.id] ?? 0) > w.time)).sort((a, b) => dist(a, p) - dist(b, p))[0]; if (sl) L.push({ kind: 'hunt', x: sl.x, z: sl.z }); }
    }
    return L.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) + (a.bias ?? 0) - Math.hypot(b.x - p.x, b.z - p.z) - (b.bias ?? 0))[0];
  }
  step() {
    const w = this.w, p = w.player;
    if (p.dead) { this.m.deaths[p.floor] = (this.m.deaths[p.floor] ?? 0) + 1; w.respawn(); this.path = null; this.goal = null; return; }
    if (p.floor === 0) return this.town();
    if (!(p.floor in this.m.floorAt)) { this.m.floorAt[p.floor] = +(w.time / 60).toFixed(1); this.m.levelAt[p.floor] = p.level; this.m.soulsAt[p.floor] = p.souls.length; this.goal = null; }
    if (p.pending.length) this.chooseSoul();
    let cmd = {};
    const foes = w.near(p.x, p.z, 13).filter((e) => e !== p && !e.dead && !e.down && isHostile(w, e, p)).sort((a, b) => dist(a, p) - dist(b, p));
    const g = this.goal && w.time < this.goal.until ? this.goal : (this.goal = { ...(this.goals() ?? { kind: 'none', x: p.x, z: p.z }), until: w.time + 12 });
    if (p.hp / p.maxHp < .35 && p.items.potion > 0 && w.time > this.used) { w.useItem('potion'); this.used = w.time + 1.5; }
    // 予備動作を見て回避
    const threat = foes.find((e) => e.act && e.act.t < .3 && e.act.target === p.id && dist(e, p) < (e.act.m.range ?? e.act.m.radius ?? e.act.m.dist ?? 4) + 2);
    if (threat && threat.act !== this.seen) { this.seen = threat.act; if (this.rng() < this.pol.skill) { const a = yawTo(threat, p) + 1.3; cmd = { mx: Math.sin(a), mz: Math.cos(a), dodge: true }; w.step(1 / 30, cmd); return; } }
    if (this.pol.talk) this.social(foes);
    let t = null;
    const near = w.near(p.x, p.z, 10).filter((e) => e.kind === 'monster' && !e.dead && !(this.pol.mercy && (surrendered(e) || stanceOf(w, e, p.id))) && canStrike(w, p, e));
    if (g.kind === 'hunt') t = near.filter((e) => e.species === g.species || isHostile(w, e, p)).sort((a, b) => dist(a, p) - dist(b, p))[0];
    t ??= foes.find((e) => dist(e, p) < 8 && canStrike(w, p, e));
    if (t && p.hp / p.maxHp < .22 && !p.items.potion) t = null;
    if (t) {
      this.m.fight++; p.lock = t.id; const d = dist(t, p) - t.r;
      if (this.cur !== t.id) { this.cur = t.id; this.t0 = w.time; }
      p.skills.forEach((s, i) => { if (cmd.skill == null && s.ready <= w.time && this.rng() < .05 && (d < 5 || ['charge', 'leap', 'proj'].includes(s.fx.kind)) && !(s.fx.kind === 'heal' && p.hp > p.maxHp * .7)) cmd.skill = i; });
      if (d > 2.4) Object.assign(cmd, w.map.walkable(p.x, p.z, t.x, t.z, .4) ? { mx: Math.sin(yawTo(p, t)), mz: Math.cos(yawTo(p, t)) } : this.goto(t.x, t.z, 1.5) ?? {}); else cmd.attack = true;
    } else {
      if (this.cur) { const e = w.get(this.cur); if (!e || e.dead) this.m.ttk.push(+(w.time - this.t0).toFixed(1)); this.cur = null; }
      if (w.channel) { w.step(1 / 30, {}); return; }
      const i = w.interactable();
      if (i && ['seal', 'chest', 'pick', 'rescue'].includes(i.kind)) { w.interact(); w.step(1 / 30, {}); this.goal = null; return; }
      if (i?.kind === 'portal' && ['portal', 'pass'].includes(g.kind)) { const F = w.floors[p.floor]; if (!F.portal || g.kind === 'pass') { w.interact(); this.goal = null; if (p.floor in F) return; w.step(1 / 30, {}); return; } }
      if (p.hp / p.maxHp < .5 && !foes.length) { this.m.idle++; w.step(1 / 30, {}); return; }
      if (g.kind === 'camp' && w.atCamp()) { while (p.items.potion < 3 && w.buy('potion', 'camp')) this.m.buys++; for (let k = 0; k < 4; k++) { const a = w.priceOf('weapon'), b = w.priceOf('armor'); const c = p.weapon <= p.armor ? 'weapon' : 'armor'; if (!(p.gold - 30 >= (c === 'weapon' ? a : b)) || !w.buy(c, 'camp')) break; this.m.buys++; } this.goal = null; if (p.hp < p.maxHp * .9) { this.m.idle++; w.step(1 / 30, {}); this.goal = { ...g, until: w.time + 1 }; return; } this.goal = this.goals()?.kind === 'camp' ? { kind: 'seal', ...w.map.poi.seal_a, until: w.time + 12 } : null; return; }
      const toto = w.ents.find((n) => n.merchant && dist(n, p) < 6); if (toto && p.items.potion < 6 && p.gold > 40 && w.buy('potion', toto.id)) this.m.buys++;
      const mv = this.goto(g.x, g.z, g.kind === 'hunt' ? 3 : 2); if (mv) { cmd = mv; this.m.walk++; } else { this.goal = null; this.m.idle++; }
      if (g.kind === 'none') this.m.idle++;
    }
    const before = p.floor; w.step(1 / 30, cmd); if (p.floor !== before) this.path = null;
  }
  chooseSoul() { const p = this.w.player, v = (s) => SPECIES[s.species].grade * 2 + SPECIES[s.species].soul.tags.reduce((n, t) => n + p.souls.filter((x) => SPECIES[x.species].soul.tags.includes(t)).length, 0); const a = p.pending[0], b = [...p.souls].sort((x, y) => v(x) - v(y))[0]; if (b && v(a) > v(b)) { this.w.fxSwap = 1; import('../src/core/progression.js').then((m) => m.swapSoul(this.w, a.uid, b.uid)); } else p.pending.shift(); }
  social(foes) {
    const w = this.w, p = w.player; if (w.time < (this.sayAt ?? 5)) return; this.sayAt = w.time + 6 + this.rng() * 14 / this.pol.talk;
    if (this.pol.chaos) {
      const e = w.near(p.x, p.z, 12).filter((e) => e.mind)[0]; if (e) p.lock = e.id; this.m.spoken++;
      const r = this.rng(); if (r < .3) w.express(this.rng.pick(ODD), { act: true }); else if (r < .75) w.express(this.rng.pick(SAY)); else if (r < .82) w.menace(); else if (r < .88) w.toggleSheath(); else if (r < .95) w.throwItem(this.rng.pick(['meat', 'potion', 'smoke'])); else if (e) w.offer(e.id, this.rng() < .5 ? { gold: 10 } : { item: 'meat' });
      return;
    }
    const n = w.near(p.x, p.z, 9).find((e) => e.kind === 'npc' && !e.town && e.leader !== p.id);
    if (this.pol.party && n && w.companionSlots() > 0) { p.lock = n.id; w.express('一緒に戦ってくれないか？'); this.m.spoken++; }
    else if (foes[0] && foes[0].hp < foes[0].maxHp * .5) { p.lock = foes[0].id; w.express('降伏しろ、命までは取らない'); this.m.spoken++; }
  }
  town() {
    const w = this.w, p = w.player;
    if (floorClosed(w, 1)) { this.done = true; return; }
    if (!this.shopped) { this.shopped = true; const pia = w.npcs.find((n) => n.id === 'pia'); p.x = pia.x + 2; p.z = pia.z; w.step(); if (w.buy('potion', 'pia')) this.m.buys++; }
    const c = this.goto(0, 29, 3); if (c) w.step(1 / 30, c); else { w.interact(); this.goal = null; }
  }
  run(minutes = 90, until = (b) => b.w.cleared && Object.values(b.w.player.bestiary).filter((x) => x.first).length >= 24) { const n = minutes * 60 * 30; for (let i = 0; i < n && !this.done && !(until?.(this)); i++) this.step(); return this.report(); }
  report() {
    const w = this.w, p = w.player, t = [...this.m.ttk].sort((a, b) => a - b), tot = this.m.fight + this.m.walk + this.m.idle || 1;
    for (const l of w.ai.log) this.m.acts[l.act] = (this.m.acts[l.act] ?? 0) + 1;
    return { min: +(w.time / 60).toFixed(1), day: +w.days.toFixed(1), floor: p.floor, maxFloor: p.maxFloor, lv: p.level, totalExp: p.totalExp, souls: p.souls.map((s) => SPECIES[s.species].soul.name), found: p.soulsFound ?? 0, kills: w.stats.kills, species: Object.values(p.bestiary).filter((b) => b.first).length, deaths: w.stats.deaths, deathsBy: this.m.deaths, floorAt: this.m.floorAt, levelAt: this.m.levelAt, gold: p.gold, gear: [p.weapon, p.armor], ttk: t.length ? [t[t.length >> 1], t[Math.floor(t.length * .9)]] : [], mix: { fight: +(this.m.fight / tot).toFixed(2), walk: +(this.m.walk / tot).toFixed(2), idle: +(this.m.idle / tot).toFixed(2) }, portals: Object.fromEntries([1, 2, 3].map((f) => [f, w.floors[f].portal?.by ?? null])), cleared: w.cleared ? +(w.cleared.day).toFixed(1) + 'd/' + w.cleared.by : null, ai: w.ai.stats, spoken: this.m.spoken };
  }
}
export { TUNING };
