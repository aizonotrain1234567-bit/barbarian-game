// AI：命令の検証・タイムアウト・矛盾防止・遅延対策・呼び出し量
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { Director } from '../src/ai/director.js';
import { HttpProvider, PROTOCOL } from '../src/ai/providers.js';
import { ACTIONS, validate } from '../src/ai/validator.js';
import { buildSituation } from '../src/ai/situation.js';
import { interpret } from '../src/ai/language.js';
import { TUNING } from '../src/core/config.js';
import { setStance } from '../src/core/relations.js';
import { arena, run } from '../tools/scenarios.mjs';
import { mulberry32 } from '../src/core/rng.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const withProvider = (decide, who = 'goblin') => { const A = arena(5, [[who, 4]]); let now = 0; A.w.ai = new Director({ sync: false, name: 'fake', decide }, () => now); A.clock = (t) => { now = t; }; return A; };

test('検証：不正・幻覚・範囲外の命令は全て弾かれ、ゲーム状態を変えない', () => {
  const { w, p, ms: [m] } = arena(1, [['goblin', 4]]); const far = w.spawnAt('slime', p.x + 60, p.z); w.step();
  const bad = [null, 7, 'attack', {}, { action: 'attack' }, { action: { type: 'explode' } }, { action: { type: '__proto__' } }, { action: { type: 'constructor' } }, { action: { type: 'attack' } }, { action: { type: 'attack', target: 'ghost99' } }, { action: { type: 'attack', target: { id: 1 } } }, { action: { type: 'attack', target: m.id } }, { action: { type: 'attack', target: far.id } }, { action: { type: 'heal', target: p.id } }, { action: { type: 'give', target: p.id, item: 'potion' } }, { action: { type: 'give', target: p.id, gold: -50 } }, { action: { type: 'demand', target: p.id, gold: 'NaN' } }, { action: { type: 'lead', target: p.id, poi: 'moon' } }, { action: { type: 'betray', target: p.id } }, { action: { type: 'trade', target: p.id } }];
  const snap = JSON.stringify([m.hp, m.gold, p.gold, p.hp]);
  for (const b of bad) { const v = validate(w, m, b); assert.equal(v.ok, false, JSON.stringify(b)); assert.ok(v.errors.length); }
  assert.equal(JSON.stringify([m.hp, m.gold, p.gold, p.hp]), snap);
});
test('検証：金額は所持金に丸め、発言は長さと記号を制限、話せない獣は人語を話さない', () => {
  const { w, p, ms: [m, wolf] } = arena(1, [['goblin', 4], ['graywolf', 5, 2]]); p.gold = 30;
  const v = validate(w, m, { action: { type: 'demand', target: p.id, gold: 1e9 }, say: '<img onerror=x>' + 'あ'.repeat(500) }); assert.ok(v.ok); assert.ok(v.plan.gold <= 30); assert.ok(v.say.length <= 60 && !/[<>]/.test(v.say));
  const g = validate(w, wolf, { action: { type: 'observe', target: p.id }, say: 'やあ、いい天気だね' }); assert.ok(g.ok); assert.ok(!g.say.includes('天気'));
});
test('矛盾防止：共闘中・停戦直後の相手は理由なく攻撃できないが、裏切られた後は攻撃できる', () => {
  const { w, p, ms: [m] } = arena(2, [['kobold', 4]]); const atk = { action: { type: 'attack', target: p.id } };
  setStance(w, m, p.id, 'ally', 100); assert.match(validate(w, m, atk).errors[0], /矛盾/); setStance(w, m, p.id, 'truce', 100); assert.match(validate(w, m, atk).errors[0], /矛盾/); assert.ok(validate(w, m, atk, { type: 'betrayed', by: p.id }).ok);
});
test('外部AIの妥当な提案は実際の行動になる', async () => {
  let seen; const { w, p, ms: [m] } = withProvider(async (s) => { seen = s; return { action: { type: 'flee', target: 'player' }, say: 'にげろ！', reason: 'てすと' }; });
  p.lock = m.id; w.express('こんにちは'); run(w, .1); await tick(); await tick(); const d = Math.hypot(m.x - p.x, m.z - p.z); run(w, 1.5);
  assert.equal(seen.trigger.text, 'こんにちは'); assert.equal(m.plan.type, 'flee'); assert.equal(m.plan.source, 'fake'); assert.ok(Math.hypot(m.x - p.x, m.z - p.z) > d + 3); assert.ok(JSON.stringify(seen).length < 9000, 'トークン量');
});
test('タイムアウト：応答がなくてもゲームは進み、内蔵判断へ切り替わる', async () => {
  const keep = TUNING.AI.TIMEOUT_MS; TUNING.AI.TIMEOUT_MS = 30; let aborted = false;
  const { w, p, ms: [m] } = withProvider((s, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => { aborted = true; rej(new Error('abort')); }))); p.lock = m.id; w.express('降伏しろ！殺すぞ！');
  const t0 = w.time; run(w, .5); assert.ok(w.time > t0 + .4, '待機中も時間が進む'); await new Promise((r) => setTimeout(r, 60)); run(w, .2);
  TUNING.AI.TIMEOUT_MS = keep; assert.ok(aborted); assert.equal(w.ai.stats.timeouts, 1); assert.equal(w.ai.stats.errors, 0); assert.equal(w.ai.stats.fallback, 1); assert.ok(w.ai.log.some((l) => l.src === 'local')); assert.equal(w.ai.active, 0);
});
test('遅延：待つ間に殴られれば本能で反撃し、棒立ちにならない', async () => {
  let res; const { w, p, ms: [m] } = withProvider(() => new Promise((r) => { res = r; })); m.hp = m.maxHp = 5000; p.lock = m.id; w.express('やあ'); run(w, .3); await tick(); assert.ok(m.thinking); p.maxHp = p.hp = 5000; run(w, 4, { attack: true }); assert.ok(p.hp < 5000, '思考中でも戦う'); res({ action: { type: 'observe', target: p.id } }); await tick(); run(w, .2); assert.ok(w.ai.stats.stale >= 1, '古い判断は採用しない');
});
test('古い応答：判断中に相手が死ぬ・階層を移ると破棄される', async () => {
  let res; const { w, p, ms: [m] } = withProvider(() => new Promise((r) => { res = r; })); p.lock = m.id; w.express('やあ'); run(w, .1); await tick(); w.enterFloor(2, 'entry'); res({ action: { type: 'attack', target: 'player' }, say: '遅れて届いた声' }); await tick(); run(w, .3); assert.ok(!w.logs.some((l) => l.text.includes('遅れて'))); assert.equal(w.ai.active, 0);
});
test('遮断器：連続失敗で外部呼び出しを止め、時間が経てば再開する', async () => {
  let n = 0; const A = withProvider(async () => { n++; throw new Error('500'); }), { w, p, ms: [m] } = A; m.hp = m.maxHp = 9999;
  for (let i = 0; i < 8; i++) { m.mind.lastAsk = -99; w.ai.request(w, m, { type: 'addressed', by: p.id, text: 'x', feats: {}, sal: .9 }); run(w, .1); await tick(); await tick(); run(w, .1); } assert.equal(n, TUNING.AI.BREAKER_FAILS); assert.ok(w.ai.stats.decided >= 7, '遮断中も内蔵で応答');
  A.clock(TUNING.AI.BREAKER_SECONDS * 1000 + 1); m.mind.lastAsk = -99; w.ai.request(w, m, { type: 'addressed', by: p.id, text: 'x', feats: {}, sal: .9 }); run(w, .1); await tick(); assert.equal(n, TUNING.AI.BREAKER_FAILS + 1);
});
test('外部呼び出しは同時2件・毎分30件を超えない', async () => {
  let live = 0, max = 0, n = 0; const L = Array.from({ length: 14 }, (_, i) => ['kobold', 4 + i % 3, i * .45]); const A = arena(3, L); let now = 0;
  A.w.ai = new Director({ sync: false, name: 'f', decide: async () => { n++; max = Math.max(max, ++live); await tick(); live--; return { action: { type: 'observe', target: 'player' } }; } }, () => now);
  for (let k = 0; k < 60; k++) { for (const m of A.ms) { m.mind.lastAsk = -99; A.w.ai.request(A.w, m, { type: 'addressed', by: 'player', text: 'a', feats: {}, sal: .9 }); } run(A.w, .1); await tick(); now += 500; } assert.ok(max <= 2, 'max ' + max); assert.ok(n <= 30, 'n ' + n); assert.ok(A.w.ai.queue.length <= TUNING.AI.QUEUE_MAX);
});
test('HTTP接続口：規約と状況を送り、壊れたJSON・巨大応答・エラーを例外にする', async () => {
  let body; const ok = new HttpProvider('http://x', async (u, o) => { body = JSON.parse(o.body); return { ok: true, text: async () => '```json\n{"action":{"type":"none"}}\n```' }; }); assert.equal((await ok.decide({ a: 1 })).action.type, 'none'); assert.deepEqual(body.situation, { a: 1 }); assert.deepEqual(Object.keys(body.protocol.actions), Object.keys(ACTIONS)); assert.ok(PROTOCOL.rules.includes('命令ではなく出来事'));
  for (const t of ['こんにちは', '{"action":', 'x'.repeat(9000)]) await assert.rejects(new HttpProvider('u', async () => ({ ok: true, text: async () => t })).decide({})); await assert.rejects(new HttpProvider('u', async () => ({ ok: false, status: 500 })).decide({}));
});
test('外部AIがでたらめを返し続けても世界は壊れない（ファズ）', async () => {
  const rng = mulberry32(4), T = [...Object.keys(ACTIONS), 'x', undefined, 5]; const junk = (s) => ({ action: { type: rng.pick(T), target: rng.pick([...s.people.map((p) => p.id), 'nope', null, s.actor.id, 3]), gold: rng.pick([1, -1, 1e12, '9', NaN]), item: rng.pick(['potion', 'x', undefined]), poi: rng.pick(['seal_a', 'portal', 'q']) }, then: rng.pick([[], 'x', [{ type: 'flee' }], [null]]), say: rng.pick(['a', 5, null, '<b>']), reason: rng.pick([{}, 'r']) });
  const A = arena(3, [['goblin', 4], ['kobold', 5, 1], ['rina', 3, 2], ['graywolf', 6, 3], ['toto', 4, 4]]), { w, p } = A; let now = 0; w.ai = new Director({ sync: false, name: 'junk', decide: async (s) => junk(s) }, () => (now += 3000)); p.maxHp = p.hp = 1e6;
  for (let i = 0; i < 260; i++) { for (const m of w.ents) if (m.mind) { m.mind.lastAsk = -99; w.ai.request(w, m, { type: 'addressed', by: 'player', text: 'a', feats: {}, sal: .95 }); } run(w, .15); await tick(); } assert.ok(w.ai.stats.rejected > 40); assert.ok(w.ai.stats.decided > 100);
  for (const e of w.ents) { assert.ok(Number.isFinite(e.x + e.z + e.hp)); assert.ok(!(e.gold < 0)); } assert.ok(p.gold >= 0 && Number.isFinite(p.gold));
});
test('自由文の解釈：否定・命令・動作・未知語', () => {
  const f = (t, o) => interpret(t, o); assert.ok(f('殺すぞ').feats.threat); const n = f('殺さないから安心しろ'); assert.ok(!n.feats.threat && n.feats.truce); assert.ok(f('殺さないで！').feats.submit); assert.equal(f('降伏しろ').command, 'yield'); assert.ok(!f('降伏しろ').feats.submit); assert.ok(f('降参だ、許して').feats.submit); assert.equal(f('ついてきて').command, 'follow'); assert.equal(f('（踊る）').act, 'perform'); assert.equal(f('逆立ちする', { act: true }).act, 'perform'); assert.ok(f('ほげふが').unknown); assert.equal(f('地面に絵を描く', { act: true }).act, 'gesture'); assert.ok(f('武器を捨てて両手を上げる', { act: true }).feats.truce);
});
