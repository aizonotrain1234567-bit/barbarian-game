// 確定仕様との一致
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { SPEC, TUNING, HOUR } from '../src/core/config.js';
import { SPECIES, SPECIES_BY_FLOOR, RESONANCE } from '../src/data/species.js';
import { contributionShare, derive, dropSoul, gainExp, rewardKill, soulChance, swapSoul } from '../src/core/progression.js';
import { activateSeal, closeDayOf, enterDungeon, floorClosed, gateClosed, startFloors, scheduleOf, openPortal, usePortal } from '../src/core/season.js';
import { dealDamage } from '../src/core/combat.js';
import { serialize, restore } from '../src/core/save.js';
import { GameMap } from '../src/core/map.js';

const inFloor = (f = 1, seed = 1) => { const w = new World({ seed }); w.enterFloor(f, 'entry'); w.step(); return w; };
const kill = (w, sp, share = 1) => { const p = w.player, m = w.spawnAt(sp, p.x + 2, p.z); m.contrib.player = m.maxHp * share; if (share < 1) m.contrib.rina = m.maxHp * (1 - share); m.hp = 0; w.onDeath(m, p); return m; };

test('階層閉鎖日は 7+3×(階層−1)', () => { assert.deepEqual([1, 2, 3, 100].map(SPEC.closeDay), [7, 10, 13, 304]); assert.equal(SPEC.FINAL_FLOORS, 100); });
test('必要EXPは 10×2^(Lv−1)', () => assert.deepEqual([1, 2, 3, 4, 5].map(SPEC.expToNext), [10, 20, 40, 80, 160]));
test('等級EXPは1〜9、ボスは+3', () => { for (let g = 1; g <= 9; g++) { assert.equal(SPEC.speciesExp(g, false), g); assert.equal(SPEC.speciesExp(g, true), g + 3); } for (const s of Object.values(SPECIES)) assert.ok(s.grade >= 1 && s.grade <= 9); for (const f of [1, 2, 3]) assert.equal(SPECIES_BY_FLOOR(f).filter((s) => s.boss).length, 1); });

test('EXPは種ごとの初回撃破のみ', () => {
  const w = inFloor(); kill(w, 'slime'); assert.equal(w.player.totalExp, 1); for (let i = 0; i < 20; i++) kill(w, 'slime'); assert.equal(w.player.totalExp, 1); kill(w, 'boar'); assert.equal(w.player.totalExp, 4); kill(w, 'goblinking'); assert.equal(w.player.totalExp, 10); assert.equal(w.player.level, 2); assert.equal(w.player.exp, 0);
});
test('貢献度が足りない討伐はEXP対象外で、後から正規に倒せば得られる', () => {
  const w = inFloor(); kill(w, 'boar', .1); assert.equal(w.player.totalExp, 0); assert.ok(!w.player.bestiary.boar.first); kill(w, 'boar', TUNING.CONTRIB_THRESHOLD); assert.equal(w.player.totalExp, 3);
});
test('トドメを刺さなくても貢献度があればEXPを得る / 回復・被弾も貢献になる', () => {
  const w = inFloor(), p = w.player, r = w.npcs.find((n) => n.id === 'rina'), m = w.spawnAt('boar', p.x + 2, p.z); w.step();
  dealDamage(w, p, m, m.maxHp * .5); dealDamage(w, r, m, 9999); assert.ok(m.dead); assert.equal(p.totalExp, 3);
  const m2 = w.spawnAt('kobold', p.x + 2, p.z); w.step(); dealDamage(w, m2, p, 30); assert.ok(contributionShare(m2, 'player') > 0);
});
test('ポータル：最初の開放者だけEXP1、開放後は誰でも通れる', () => {
  const w = inFloor(), p = w.player, r = w.npcs.find((n) => n.id === 'rina');
  assert.equal(openPortal(w, 1, p), false, '封印が残っていれば開かない'); assert.equal(usePortal(w, p), 'closed');
  for (const id in w.floors[1].seals) activateSeal(w, 1, id, r); assert.equal(openPortal(w, 1, p), true); assert.equal(p.totalExp, 1); assert.equal(openPortal(w, 1, p), false); assert.equal(p.totalExp, 1);
  assert.equal(usePortal(w, r), 'ok'); assert.equal(r.floor, 2); assert.equal(usePortal(w, p), 'ok'); assert.equal(p.floor, 2);
  const w2 = inFloor(1, 2), r2 = w2.npcs.find((n) => n.id === 'rina'); for (const id in w2.floors[1].seals) activateSeal(w2, 1, id, r2); openPortal(w2, 1, r2); assert.equal(w2.player.totalExp, 0, '他人が開けたらEXPなし'); assert.equal(usePortal(w2, w2.player), 'ok');
});
test('閉鎖時に街へ強制帰還。それ以外に街へ戻る手段はない', () => {
  const w = inFloor(), p = w.player; w.time = 7 * TUNING.DAY_SECONDS - 1; w.step(); assert.equal(p.floor, 1);
  for (let i = 0; i < 40; i++) w.step(); assert.equal(p.floor, 0); assert.ok(floorClosed(w, 1)); assert.ok(!floorClosed(w, 2));
  p.x = 0; p.z = 28; w.step(); w.interact(); assert.equal(p.floor, 0, '閉鎖後は入れない');
  const w2 = inFloor(1, 3); w2.player.x = w2.map.poi.entry.x; w2.player.z = w2.map.poi.entry.z; w2.step(); assert.notEqual(w2.interactable()?.kind, 'back'); dealDamage(w2, null, w2.player, 1e5); w2.onDeath; assert.ok(w2.player.dead); w2.respawn(); assert.equal(w2.player.floor, 1, '戦闘不能でも街には戻らない');
});
test('第1層が閉じても第2層にいれば残れる（10日目に帰還）', () => { const w = inFloor(2); w.time = 7.5 * TUNING.DAY_SECONDS; w.step(); assert.equal(w.player.floor, 2); w.time = 10 * TUNING.DAY_SECONDS; w.step(); assert.equal(w.player.floor, 0); });
test('24時間で再出現', () => {
  const w = inFloor(), p = w.player, m = w.ents.find((e) => e.slot && e.species === 'slime'), slot = m.slot; m.contrib.player = m.maxHp; m.hp = 0; w.onDeath(m, p); const at = w.floors[1].slots[slot]; assert.ok(Math.abs(at - w.time - 24 * HOUR()) < .1);
  w.time = at - 1; for (let i = 0; i < 20; i++) w.step(); assert.ok(!w.ents.some((e) => e.slot === slot && !e.dead)); for (let i = 0; i < 90; i++) w.step(); assert.ok(w.ents.some((e) => e.slot === slot && !e.dead));
});
test('月が替わるとダンジョンが再開し、図鑑・魂・レベルは残る', () => {
  const w = inFloor(), p = w.player; kill(w, 'slime'); dropSoul(w, 'slime'); for (const id in w.floors[1].seals) activateSeal(w, 1, id, p); openPortal(w, 1, p); w.time = 7 * TUNING.DAY_SECONDS; w.step(); assert.equal(p.floor, 0); w.rest('month');
  assert.equal(w.month, 2); assert.ok(!floorClosed(w, 1)); assert.equal(w.floors[1].portal, null); assert.equal(p.souls.length, 1); const e = p.totalExp; w.enterFloor(1, 'entry'); kill(w, 'slime'); assert.equal(p.totalExp, e, '翌月も初回撃破は1度きり');
});
test('魂：保有上限はレベルと同数、超過分は保留して入替、スキルと能力が付く', () => {
  const w = inFloor(), p = w.player, hp = p.maxHp; dropSoul(w, 'slime'); assert.equal(p.souls.length, 1); assert.ok(p.maxHp > hp); assert.equal(p.skills[0].id, 'regen');
  dropSoul(w, 'graywolf'); assert.equal(p.souls.length, 1); assert.equal(p.pending.length, 1); assert.equal(swapSoul(w, p.pending[0].uid, p.souls[0].uid), true); assert.equal(p.souls[0].species, 'graywolf'); assert.equal(p.maxHp, hp);
  dropSoul(w, 'boar'); gainExp(w, 10, 't'); assert.equal(p.level, 2); assert.equal(p.souls.length, 2, 'レベルアップで保留分を取り込む');
});
test('魂は超低確率：初回0.5%、同種討伐で上昇し上限5%（実測一致）', () => {
  assert.equal(soulChance(1), .005); assert.ok(soulChance(10) > soulChance(2)); assert.equal(soulChance(1000), .05);
  const w = inFloor(1, 9), p = w.player; p.bestiary.slime = { kills: 5000, first: true }; let n = 0; for (let i = 0; i < 4000; i++) { const b = p.soulsFound ?? 0; rewardKill(w, { species: 'slime', maxHp: 10, contrib: { player: 10 }, x: 0, z: 0, floor: 1 }); n += (p.soulsFound ?? 0) - b; p.pending.length = 0; } assert.ok(n / 4000 > .038 && n / 4000 < .062, String(n / 4000));
});
test('魂ビルド：全魂に固有スキル、全タグに共鳴、組合せで性能が変わる', () => {
  const ids = Object.values(SPECIES).map((s) => s.soul.skill.id); assert.equal(new Set(ids).size, ids.length); for (const s of Object.values(SPECIES)) for (const t of s.soul.tags) assert.ok(RESONANCE[t]);
  const w = inFloor(), p = w.player, set = (...a) => { p.level = 4; p.souls = a.map((s, i) => ({ uid: 'u' + i, species: s })); derive(p); return { atk: p.atk, hp: p.maxHp, cdr: p.mods.cdr, dot: p.mods.dot }; };
  const a = set('graywolf', 'boar', 'kobold'), b = set('webspider', 'arachne', 'sporecap'); assert.ok(b.dot > a.dot + .5); assert.ok(a.atk !== b.atk); const one = set('graywolf').atk; assert.ok(set('graywolf', 'graywolf').atk > one * 1.1);
});
test('固定マップ：何度作っても同一で、全地点・全出現位置に歩いて到達できる', () => {
  for (const f of [1, 2, 3]) { const a = new GameMap(f), b = new GameMap(f); assert.deepEqual(a.tiles, b.tiles); assert.deepEqual(a.spawnSlots, b.spawnSlots); const [x, z] = a.def.entry; for (const p of a.pois) assert.ok(a.findPath(x, z, p.x, p.z).reached, `${f}:${p.id}`); for (const s of a.spawnSlots) assert.ok(a.findPath(x, z, s.x, s.z).reached, s.id); assert.ok(a.n * 2 >= 300, '広いマップ'); }
});
test('セーブ／ロードで進行が保たれる', () => {
  const w = inFloor(), p = w.player; kill(w, 'boar'); dropSoul(w, 'boar'); activateSeal(w, 1, 'seal_a', p); w.npcs[0].mind.rel.player = { trust: .5, fear: 0, anger: 0, debt: 0 }; const d = JSON.parse(JSON.stringify(serialize(w))); const v = new World({ seed: 99 }); assert.ok(restore(v, d));
  assert.equal(v.player.totalExp, 3); assert.equal(v.player.souls[0].species, 'boar'); assert.equal(v.floors[1].seals.seal_a, 'player'); assert.equal(v.player.floor, 1); assert.equal(v.npcs[0].mind.rel.player.trust, .5); for (let i = 0; i < 60; i++) v.step(); assert.equal(restore(new World(), { version: 999 }), false);
});
test('層の分離：core / ai / data は描画・入力・UI・ブラウザに依存しない', async () => {
  const fs = await import('node:fs'); const R = new URL('../src/', import.meta.url);
  for (const d of ['core', 'ai', 'data']) for (const f of fs.readdirSync(new URL(d, R))) { const s = fs.readFileSync(new URL(`${d}/${f}`, R), 'utf8'); assert.ok(!/from '(three|\.\.\/(render|input|ui)\/)/.test(s), f); assert.ok(!/\b(document|window|localStorage)\./.test(s), f); }
  for (const f of fs.readdirSync(new URL('input', R))) assert.ok(!/from '/.test(fs.readFileSync(new URL('input/' + f, R), 'utf8')), 'input は独立');
});
test('見切り：倒された種からのダメージが減り、上限があり、倒すと戻り、保存される（仮置き）', async () => {
  const { arena } = await import('../tools/scenarios.mjs'), { dealDamage } = await import('../src/core/combat.js'), { serialize, restore } = await import('../src/core/save.js');
  const { w, p, ms: [m] } = arena(41, [['goblin', 3]]);
  const avg = () => { let s = 0; for (let i = 0; i < 200; i++) { p.hp = p.maxHp = 1e6; p.inv = 0; s += dealDamage(w, m, p, 100, {}); } return s / 200; };
  const a = avg(); for (let i = 0; i < 9; i++) { p.dead = false; p.inv = 0; p.hp = 1; dealDamage(w, m, p, 999, {}); assert.ok(p.dead); } p.dead = false;
  assert.equal(p.bestiary.goblin.learn, 5); assert.ok(Math.abs(avg() / a - .5) < .06, `比 ${avg() / a}`);
  for (const n of w.npcs) if (n.floor < 0) n.floor = 0; // arena は他の人物を場外へ退避しているので戻す
  const w2 = new w.constructor({ seed: 41 }); assert.ok(restore(w2, JSON.parse(JSON.stringify(serialize(w))))); assert.equal(w2.player.bestiary.goblin.learn, 5);
  p.hp = p.maxHp; dealDamage(w, p, m, 1e6, {}); assert.equal(p.bestiary.goblin.learn, 0);
});
test('ボスの傷：倒れて挑み直すと傷と貢献度の半分が残る（仮置き）', () => {
  const w = inFloor(1), p = w.player, b = w.ents.find((e) => e.boss); b.hp = b.maxHp * .4; b.contrib.player = 200; p.dead = true; w.respawn();
  const c = w.ents.find((e) => e.boss); assert.notEqual(c, b); assert.ok(Math.abs(c.hp / c.maxHp - .7) < .01); assert.equal(c.contrib.player, 100); assert.equal(w.player.floor, 1);
  for (let i = 0; i < 30 * 20; i++) { p.hp = p.maxHp; w.step(); } assert.ok(c.hp / c.maxHp < .72, `歩いて戻る間に全快しない ${c.hp / c.maxHp}`);
});
test('大型の魔物がプレイヤーの真上に居座らない（跳びかかりの着地後）', async () => {
  const { arena } = await import('../tools/scenarios.mjs'); for (const s of ['goblinking', 'flamedragon']) { const { w, p, ms: [m] } = arena(3, [[s, 5]]); m.x = p.x; m.z = p.z; let n = 0; for (let i = 0; i < 20; i++) { p.hp = p.maxHp = 1e6; w.step(1 / 30, { mx: 0, mz: 0 }); n = Math.hypot(m.x - p.x, m.z - p.z); } assert.ok(n > (m.r + p.r) * .8, `${s} ${n}`); }
});
test('節目：到達した節目から翌月始められ、閉鎖日は開始階層から数える', () => {
  const keep = TUNING.MILESTONE, D = TUNING.DAY_SECONDS; assert.equal(keep, 5); assert.ok(SPEC.closeDay(keep) <= TUNING.MONTH_DAYS);
  try {
    TUNING.MILESTONE = 2; const w = new World({ seed: 4 }), p = w.player; assert.deepEqual(startFloors(w), [1]); assert.equal(enterDungeon(w, 3), false, '未到達の節目は選べない');
    assert.equal(enterDungeon(w, 1), true); assert.deepEqual([1, 2, 3].map((f) => closeDayOf(w, f)), [7, 10, 13], '第1階層からは確定仕様の式そのまま'); assert.equal(enterDungeon(w, 1), false, '迷宮の中からは入り直せない');
    w.enterFloor(3, 'entry'); assert.equal(w.events.filter((e) => e.type === 'milestone').length, 1); w.enterFloor(3, 'entry'); assert.equal(w.events.filter((e) => e.type === 'milestone').length, 1, '知らせは一度だけ'); w.time = 13 * D; w.step(); assert.equal(p.floor, 0); assert.ok(gateClosed(w)); assert.equal(enterDungeon(w, 3), false, '門が閉じた月は入れない');
    w.rest('month'); assert.equal(w.startFloor, 1); assert.deepEqual(startFloors(w), [1, 3]); const npcs = w.npcs.filter((n) => n.adventurer); assert.ok(npcs.every((n) => n.floor === 1));
    assert.equal(enterDungeon(w, 3), true); assert.equal(p.floor, 3); assert.equal(closeDayOf(w, 3), 7); assert.ok(floorClosed(w, 1) && floorClosed(w, 2) && !floorClosed(w, 3)); assert.ok(npcs.every((n) => n.floor === 3), '競争相手も同じ節目に集まる'); assert.deepEqual(scheduleOf(w, 3), [2.6, 3.9, 5.1, 6.1]);
    const e = w.map.poi.entry; p.x = e.x; p.z = e.z; w.step(); assert.notEqual(w.interactable()?.kind, 'back', '手前の階層には戻れない');
    w.time = w.monthStart + 7 * D; w.step(); assert.equal(p.floor, 0, '7日目に帰還'); w.rest('month'); assert.equal(enterDungeon(w, 1), true, '節目があっても最初から選べる'); assert.ok(!floorClosed(w, 2));
  } finally { TUNING.MILESTONE = keep; }
});
test('節目：100階層を仮定しても、どの階層も月内に閉じ、節目5つ先まで届く', () => {
  for (let s = 1; s <= 96; s += TUNING.MILESTONE) { const w = { startFloor: s }; for (let k = 0; k <= TUNING.MILESTONE; k++) assert.equal(closeDayOf(w, s + k), 7 + 3 * k); assert.ok(closeDayOf(w, s + 20) <= TUNING.MONTH_DAYS); }
});
