// 仕様の検査： node check.mjs  — 物語の質は測れないが、矛盾・抜け・数字の破綻はここで止める
import * as W from './world.mjs'; import { floors, arcs } from './floors.mjs';
const errs = [], ok = (c, m) => c || errs.push(m), uniq = (a, m) => ok(new Set(a).size === a.length, m + ' に重複：' + a.filter((x, i) => a.indexOf(x) !== i));
const ids = new Set(W.senses.map((s) => s.id)), people = floors.flatMap((f) => f.people.map((p) => ({ ...p, f: f.f }))), secrets = floors.flatMap((f) => f.secrets.map((s) => ({ ...s, f: f.f })));
ok(floors.length === 11 && floors.every((f, i) => f.f === i), '街＋10階層'); uniq(people.map((p) => p.n), '人物名'); uniq(secrets.map((s) => s.id), '秘密'); uniq(floors.map((f) => f.hook), '見出し');
for (const f of floors) { if (f.f) { ok(ids.has(f.sense), f.name + ' 感覚が未定義'); ok(f.first, f.name + ' 最初の驚き'); const b = f.boss; ok(b?.seen && b.real && b.fight && b.sneak && b.talk, f.name + ' 三つの勝ち方'); } if (f.f && f.f < 10) { ok(f.factions.length === 3, f.name + ' 三つの勢力'); ok(f.people.length === 6, f.name + ' 六人'); ok(f.secrets.length === 2, f.name + ' 二つの秘密'); } }
for (const p of people) ok(p.u && p.e && p.a && p.c.length >= 2, `${p.n} 選択が2つ未満か、欠けがある`);
for (const s of secrets) { ok(s.tells.length >= 3 && new Set(s.tells.map((t) => t[0])).size >= 3, s.id + ' 痕跡が3種類ない'); ok(s.near && s.how && s.gate && s.get, s.id + ' 惜しい反応・腕・報酬の欠け'); }
for (const [a, b] of W.overlaps) ok(ids.has(a) && ids.has(b) && a !== b, `重ね見 ${a}+${b}`); uniq(W.overlaps.map(([a, b]) => [a, b].sort().join('+')), '重ね見');
for (const a of arcs) ok(a.steps.length === 4 && a.steps.every(([f]) => floors[f]), a.id);
// 予告：どの組み合わせでも、最低1つは読める
ok(W.senses.every((s) => s.ch === null || W.channels.includes(s.ch)), '経路名'); for (const a of W.senses) for (const b of W.senses) if (a.id < b.id) for (const mute of [null, ...W.channels]) { // mute＝主がもともと出さない経路
  const left = W.channels.filter((c) => c !== mute && c !== a.ch && c !== b.ch); ok(left.length >= 1, `予告が消える ${a.id}+${b.id} 無${mute}`); }
ok(W.MAX_OPEN === 2, '同時に開ける感覚は2つまで');
for (const s of secrets) ok(!/これまで一度も|二度と試せ/.test(s.how), s.id + ' 取り返しがつかない');
ok(floors[0].people.filter((p) => p.r.startsWith('外から来た')).length === 4, '外から来た四人');
// 黙し王は音を出さない → 残り3経路で足りるか
ok(W.channels.length - 1 >= W.MIN_TELL, '音のない主は予告3つを満たせない');
// 名のかけらは10個
const frag = secrets.filter((s) => s.get.includes('名のかけら')); ok(frag.length === 10 && new Set(frag.map((s) => s.f)).size === 10, `名のかけら ${frag.length}個 階層${[...new Set(frag.map((s) => s.f))]}`);
// EXP：各階層7種（主を含む）
let exp = 0, lv = 1, need = 10; const curve = []; for (let f = 1; f <= 9; f++) { exp += 7 * f + 3 + 1; while (exp >= need) { lv++; need += 10 * 2 ** (lv - 1); } curve.push(`${f}階層まで EXP${exp} Lv${lv}`); }
ok(lv === 6, '第九階層までにLv6'); const last = 7 + 3 * 9; ok(last === 34, '第十階層の閉鎖日');
console.log(curve.join('\n')); console.log(`人物${people.length} 秘密${secrets.length} 感覚${W.senses.length} 重ね見${W.overlaps.length} 選択肢${people.reduce((n, p) => n + p.c.length, 0)}  最終閉鎖 ${last}日目`);
console.log(errs.length ? '問題：\n' + errs.join('\n') : '検査：問題なし'); process.exitCode = errs.length ? 1 : 0;
