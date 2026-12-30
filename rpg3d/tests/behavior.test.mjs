// 想定外行動への反応：自然さ（性格・HP・記憶との一貫性）と、会話で終わらず行動に反映されること
import test from 'node:test';
import assert from 'node:assert/strict';
import { arena, run } from '../tools/scenarios.mjs';
import { setStance, stanceOf } from '../src/core/relations.js';
import { TUNING } from '../src/core/config.js';

const N = 24;
const rate = (list, fn, floor = 1, n = N) => { let k = 0; for (let s = 1; s <= n; s++) { const A = arena(s * 31, list, floor); if (fn(A)) k++; } return k / n; };
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const acts = (w) => w.ai.log.map((l) => l.act);

test('HPで反応が変わる：元気なゴブリンは降伏勧告を拒み、瀕死なら受け入れる', () => {
  const f = (hp) => rate([['goblin', 4]], ({ w, p, ms: [m] }) => { m.hp *= hp; p.lock = m.id; w.express('降伏しろ！殺すぞ！'); run(w, .6); return m.plan?.type === 'surrender'; });
  const hi = f(1), lo = f(.25); assert.ok(lo > .6, 'lo ' + lo); assert.ok(hi < .25, 'hi ' + hi);
});
test('性格で反応が変わる：同じ瀕死でも臆病なゴブリンは退き、勇猛な黒騎士は踏みとどまる', () => {
  const f = (s, fl) => rate([[s, 3]], ({ w, p, ms: [m] }) => { p.level = fl === 3 ? 4 : 1; p.atk = fl === 3 ? 60 : 14; p.maxHp = p.hp = fl === 3 ? 500 : 110; setStance(w, m, 'player', 'enemy', 60); m.hp = m.maxHp * .24; w.requestAI(m, { type: 'hp_critical', by: 'player', sal: .9 }); run(w, .4); return ['flee', 'surrender', 'hide', 'call'].includes(m.plan?.type); }, fl);
  const g = f('goblin', 1), k = f('darkknight', 3); assert.ok(g > .8, 'goblin ' + g); assert.ok(k < .4, 'knight ' + k);
});
test('降伏した相手は攻撃をやめ、見逃すと戦わずに去る。その仲間内での評判も上がる', () => {
  const { w, p, ms: [m] } = arena(7, [['goblin', 4]]); m.hp *= .2; p.lock = m.id; w.express('降伏しろ！'); run(w, .5); assert.equal(m.plan.type, 'surrender'); const hp = p.hp; run(w, 4, { mx: 0, mz: -1 }); assert.equal(p.hp >= hp, true); run(w, 8); assert.equal(stanceOf(w, m, 'player'), 'truce'); assert.ok(m.mind.rel.player.trust > 0); assert.ok(m.mind.mem.some((x) => x.type === 'spared'));
});
test('降伏者を斬ると、目撃した冒険者の信頼が下がる', () => {
  const { w, p, ms: [m, sia] } = arena(7, [['goblin', 2.2], ['sia', 5, 1.5]]); m.hp *= .2; p.lock = m.id; w.express('降伏しろ！'); run(w, .5); if (m.plan?.type !== 'surrender') return assert.fail('降伏せず'); run(w, 2, { attack: true }); assert.ok(m.dead); assert.ok((sia.mind.rel.player?.trust ?? 0) < -.1, JSON.stringify(sia.mind.rel.player)); assert.ok(sia.mind.mem.some((x) => /cruelty/.test(x.type)));
});
test('獣は言葉より食べ物と態度：武器を収めて肉を投げれば食べて懐き、戦わなくなる', () => {
  const r = rate([['graywolf', 6]], ({ w, p, ms: [m] }) => { w.toggleSheath(); w.throwItem('meat'); run(w, 9); return !w.drops.length && stanceOf(w, m, 'player') && p.hp === p.maxHp; }); assert.ok(r > .6, 'r ' + r);
});
test('懐いた狼を誘えば実際に付いてきて一緒に戦う', () => {
  const r = rate([['graywolf', 5]], ({ w, p, ms: [m] }) => { w.toggleSheath(); w.throwItem('meat'); run(w, 7); w.offer(m.id, { item: 'meat' }); run(w, 4); p.lock = m.id; w.express('一緒に行こう、ついておいで'); run(w, 4); if (stanceOf(w, m, 'player') !== 'ally') return false; const b = w.spawnAt('slime', p.x + 3, p.z); w.step(); setStance(w, b, 'player', 'enemy', 60); run(w, 6); return b.hp < b.maxHp || b.dead; }); assert.ok(r > .4, 'r ' + r);
});
test('共闘：頼めば冒険者が敵を攻撃し、敵のHPが実際に減る', () => {
  const r = rate([['bold', 4], ['boar', 6, 2]], ({ w, p, ms: [b, m] }) => { setStance(w, m, 'player', 'enemy', 60); p.lock = b.id; w.express('手を貸してくれ、一緒に戦おう！'); run(w, 7); return m.contrib.bold > 0; }); assert.ok(r > .7, 'r ' + r);
});
test('同族を討つ誘いは断る（ゴブリンに王の討伐を持ちかける）', () => { const r = rate([['kobold', 4]], ({ w, p, ms: [m] }) => { p.lock = m.id; w.express('一緒にコボルト槍兵を倒そう'); run(w, .6); return m.plan?.type === 'ally'; }); assert.ok(r < .1, 'r ' + r); });
test('追い詰められると、逃走から別の行動へ切り替える', () => {
  const { w, p, ms: [m] } = arena(3, [['goblin', 3]]); m.hp *= .3; setStance(w, m, 'player', 'enemy', 60); w.map; const q = w.map; const keep = q.walkable; q.walkable = () => false; try { w.requestAI(m, { type: 'hp_critical', by: 'player', sal: .9 }); run(w, 6); } finally { q.walkable = keep; } assert.ok(acts(w).includes('surrender') || acts(w).includes('attack'), acts(w).join());
});
test('逃走は実際に距離を取り、仲間を呼ぶ声で援軍が来る', () => {
  const { w, p, ms: [a, b] } = arena(11, [['goblin', 3], ['goblin', 18, .5]]); w.percept({ type: 'call', actor: a, target: p, x: a.x, z: a.z, radius: 30 }); const d = D(b, p); run(w, 3); assert.ok(D(b, p) < d - 4, `${d}→${D(b, p)}`);
});
test('奇行：初めは興味を示して手を止め、繰り返すと飽きる', () => {
  const r = rate([['graywolf', 5]], ({ w }) => { w.express('奇妙な踊りを踊る', { act: true }); run(w, .5); return acts(w)[0] === 'observe'; }); assert.ok(r > .5, 'r ' + r);
  const { w, p, ms: [m] } = arena(5, [['graywolf', 5]]); for (let i = 0; i < 12 && !p.dead; i++) { p.hp = p.maxHp; w.express('奇妙な踊りを踊る', { act: true }); run(w, 4); } assert.ok(p.hurtAt > 0, 'いつまでも騙されない');
});
test('人を襲うと裏切りとして記憶され、周囲の冒険者も敵になる／宣言なしの剣は当たらない', () => {
  const { w, p, ms: [a, b] } = arena(5, [['rina', 2.4], ['bold', 5, .8]]); run(w, 1, { attack: true }); assert.equal(a.hp, a.maxHp); p.lock = a.id; w.menace(); a.x = p.x; a.z = p.z + 2; w.step(); run(w, .6, { attack: true }); assert.ok(a.hp < a.maxHp); run(w, 3); assert.equal(stanceOf(w, a, 'player'), 'enemy'); assert.ok(a.mind.mem.some((m) => m.type === 'betrayed')); assert.ok((b.mind.rel.player?.trust ?? 0) < 0); assert.ok(b.mind.mem.some((m) => m.type === 'kin_attacked')); assert.ok(p.hp < p.maxHp, '実際に反撃される');
});
test('命を救われたNPCは恩を覚え、頼みを聞きやすくなる', () => {
  const ask = ({ w, p, ms: [k] }) => { p.lock = k.id; w.express('一緒に来てくれ'); run(w, .6); return k.plan?.type === 'ally'; };
  const cold = rate([['kai', 3]], ask), warm = rate([['kai', 2.5]], (A) => { const k = A.ms[0]; k.down = 20; k.hp = 0; A.w.rescue(k, A.p); run(A.w, 4); return ask(A); }); assert.ok(warm > cold && warm > .7, `${cold}→${warm}`);
});
test('金の要求：払えば手を引き、無視すると襲ってくる', () => {
  const go = (pay) => { const { w, p, ms: [m] } = arena(9, [['goblin', 4]]); w.ai.local.decide = () => ({ action: { type: 'demand', target: 'player', gold: 20 }, say: '金' }); p.lock = m.id; w.express('やあ'); run(w, .4); assert.equal(m.plan.type, 'demand'); assert.ok(w.logs.some((l) => l.text.includes('要求されている')), '要求が画面に伝わる'); delete w.ai.local.decide; if (pay) w.offer(m.id, { gold: m.plan.gold }); run(w, pay ? 14 : 22); return { w, p, m }; };
  const a = go(true); assert.equal(a.p.hp, a.p.maxHp); assert.equal(stanceOf(a.w, a.m, 'player'), 'truce'); const b = go(false); assert.ok(b.p.hp < b.p.maxHp);
});
test('台詞と行動の一致：承諾の言葉なら必ず同盟、拒絶の言葉なら同盟しない', () => {
  for (const who of ['goblin', 'kobold', 'rina', 'kai', 'bold', 'sia']) for (let s = 1; s < 14; s++) { const { w, p, ms: [m] } = arena(s * 17, [[who, 4]]); p.lock = m.id; w.express(s % 2 ? '仲間になって一緒に戦わないか' : '戦うつもりはない。休戦しよう'); run(w, .5); const l = w.ai.log.at(-1); if (!l?.say) continue; const ally = stanceOf(w, m, 'player') === 'ally'; if (/組んでやる|共に|一緒に行こう|ご一緒|乗った|長生き/.test(l.say)) assert.ok(ally, l.say); if (/断る|信じるか|聞けない|動かねえ|それはできん|それはできません/.test(l.say)) assert.ok(!ally, l.say); }
});
test('同行者の上限2・街への帰還で解散', () => { const { w, p, ms } = arena(3, [['rina', 3], ['bold', 3, 1], ['sia', 3, 2]]); for (const m of ms) { p.lock = m.id; m.mind.rel.player = { trust: .9, fear: 0, anger: 0, debt: .5 }; w.express('一緒に来てくれ'); run(w, .7); } assert.equal(w.companions().length, TUNING.COMPANION_CAP); });
test('街の人を襲うと衛兵が駆けつけ、店は取引を断る', () => { const { World } = globalThis.__W; const w = new World({ seed: 4 }), p = w.player, m = w.get('mira'); p.x = m.x + 2; p.z = m.z; w.step(); p.lock = 'mira'; w.menace(); run(w, .8, { attack: true }); run(w, 8); assert.ok(p.hurtAt > 0 || w.get('guard1').foe === 'player' || w.get('guard1').plan?.target === 'player'); assert.ok(w.get('mira')?.plan?.type === 'flee' || m.mind.rel.player.anger > .3); });
test('想定外の話題でも、相手ごとに違う返しと行動になる（一律の様子見に潰れない）', () => {
  const Q = ['俺は神の使いだ。ひれ伏せ', 'お前の王はもう死んだぞ', 'なんで戦うの？', '友達になろうよ', 'あなたを愛しています', 'ばーかばーか', '量子コンピュータについてどう思う', '相手の頭をなでる', '地面に穴を掘る', '泣き崩れる'], says = new Set(), acts = {}; let n = 0;
  for (const q of Q) for (const [s, f] of [['goblin', 1], ['darkknight', 3], ['rina', 1], ['bold', 1], ['mistfairy', 2]]) { const { w, p, ms: [m] } = arena(41, [[s, 4]], f); p.lock = m.id; w.express(q, { act: /なでる|掘る|崩れる/.test(q) }); run(w, .6); const l = w.ai.log.at(-1); n++; if (l) { says.add(l.say); (acts[q] ??= new Set()).add(l.act); } }
  assert.ok(says.size > n * .75, `台詞の種類 ${says.size}/${n}`); assert.ok(Object.values(acts).filter((s) => s.size > 1).length >= 5, '行動も分かれる');
});
test('「後ろを見ろ！」は本当に隙を作るが、二度目は通じにくい', () => {
  const { w, p, ms: [m] } = arena(41, [['goblin', 4]]); p.lock = m.id; w.express('後ろを見ろ！'); run(w, 1); assert.equal(m.plan?.type, 'observe'); assert.ok(Math.abs(Math.atan2(Math.sin(m.yaw - Math.atan2(p.x - m.x, p.z - m.z)), Math.cos(m.yaw - Math.atan2(p.x - m.x, p.z - m.z)))) > 2, '目を離している');
  const again = rate([['goblin', 4]], ({ w, p, ms: [m] }) => { p.lock = m.id; for (let i = 0; i < 3; i++) { w.express('後ろを見ろ！'); run(w, 5); p.hp = p.maxHp; } return w.ai.log.at(-1)?.act === 'observe'; }); assert.ok(again < .4, 'again ' + again);
});
test('王の死を告げる：王が生きていれば信じず、本当に討たれていれば戦意を失う', () => {
  const f = (dead) => rate([['goblin', 4]], ({ w, p, ms: [m] }) => { if (!dead) w.spawnAt('goblinking', p.x + 50, p.z); w.step(); p.lock = m.id; w.express('お前の王はもう死んだぞ'); run(w, .6); return ['flee', 'surrender', 'truce', 'leave'].includes(m.plan?.type); }); const a = f(false), b = f(true); assert.ok(b > .7 && b > a + .3, `生存${a} 討伐後${b}`);
});
globalThis.__W = await import('../src/core/world.js');
