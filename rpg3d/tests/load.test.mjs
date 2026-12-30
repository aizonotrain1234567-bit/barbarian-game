// 速度・負荷
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { arena } from '../tools/scenarios.mjs';
import { setStance } from '../src/core/relations.js';
import { Bot } from '../tools/bot.mjs';

test('通常プレイ5分：1刻み平均1ms未満・AI判断は毎分60件未満（毎フレーム呼ばない）', () => {
  const b = new Bot(21, 'balanced'); b.run(.6); const T = []; const n0 = b.w.ai.stats.decided, t0 = b.w.time; for (let i = 0; i < 9000; i++) { const t = performance.now(); b.step(); T.push(performance.now() - t); } T.sort((x, y) => x - y); const avg = T.reduce((a, c) => a + c, 0) / T.length, per = (b.w.ai.stats.decided - n0) / ((b.w.time - t0) / 60);
  assert.ok(avg < 1, 'avg ' + avg); assert.ok(T[Math.floor(T.length * .99)] < 8, 'p99 ' + T[Math.floor(T.length * .99)]); assert.ok(per < 60, 'AI/min ' + per);
});
test('60体の乱戦でも1刻み平均4ms未満', () => { const { w, p } = arena(3, Array.from({ length: 60 }, (_, i) => [i % 2 ? 'goblin' : 'graywolf', 5 + i % 9, i * .4])); p.maxHp = p.hp = 1e7; for (const e of w.ents) if (e.mind) setStance(w, e, 'player', 'enemy', 999); const t = performance.now(); for (let i = 0; i < 900; i++) w.step(1 / 30, { attack: i % 9 === 0 }); const avg = (performance.now() - t) / 900; assert.ok(avg < 4, 'avg ' + avg); });
test('月またぎ3か月の長時間進行で数が膨らまない', () => { const w = new World({ seed: 2 }); for (let m = 0; m < 3; m++) { w.enterFloor(1, 'entry'); for (let i = 0; i < 3000; i++) w.step(1 / 30, { mx: Math.sin(i / 90), mz: Math.cos(i / 70), attack: i % 15 === 0 }); if (w.player.dead) w.respawn(); w.enterFloor(0, 'square'); w.rest('month'); } assert.equal(w.month, 4); assert.ok(w.ents.length < 20 && w.events.length <= 401 && w.logs.length <= 200 && w.byId.size < 20, `${w.ents.length} ${w.byId.size}`); });
