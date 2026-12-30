// 全画面パネル（開いている間は時間が止まる）
import { h, hex } from './dom.js';
import { SPEC, TUNING } from '../core/config.js';
import { RESONANCE, SPECIES } from '../data/species.js';
import { ITEMS } from '../data/npcs.js';
import { releaseSoul, resonanceOf, soulChance, swapSoul } from '../core/progression.js';
import { closeDayOf, enterDungeon, floorClosed, gateClosed, nextMilestone, startFloors } from '../core/season.js';
import { GEAR_MAX } from '../core/world.js';
import { ACT, GRADE, statsText } from './text.js';
import { clock } from './hud.js';

const TRIB = { wary: '警戒' };
const orb = (s) => h('i.orb', { style: { '--c': hex(SPECIES[s].color) } });
export class Panels {
  constructor(root, app) { this.app = app; this.box = h('div.sheet', { role: 'dialog', 'aria-modal': 'true', tabIndex: -1 }); this.wrap = h('div.shade', { hidden: true, onclick: (e) => { if (e.target === this.wrap && !this.sticky) this.close(); } }, this.box); root.append(this.wrap); }
  get isOpen() { return !this.wrap.hidden; }
  open(name, arg) { this.name = name; this.arg = arg; this.sticky = ['death', 'title'].includes(name); this.confirm = null; this.wrap.hidden = false; this.wrap.className = 'shade ' + name; this.render(); this.box.scrollTop = 0; this.box.focus({ preventScroll: true }); this.app.onPanel(true); }
  close() { if (this.wrap.hidden) return; this.wrap.hidden = true; this.name = null; this.app.onPanel(false); }
  render() { const y = this.box.scrollTop, r = this['p_' + this.name](this.app.w, this.arg); this.box.replaceChildren(...[r].flat(2).filter(Boolean)); this.box.scrollTop = y; }
  head(t, sub) { return h('header', {}, h('div', {}, h('h2', { text: t }), sub && h('p', { text: sub })), h('button.x', { onclick: () => this.close(), 'aria-label': '閉じる', text: '閉じる' })); }
  do(fn, s = 'ui') { return () => { const r = fn(); this.app.sound(r === false ? 'bad' : s); if (this.name) this.render(); }; }

  p_title() {
    const has = this.app.hasSave(); return [h('h1', { text: '魂喰らいの蛮族' }), h('p.lead', { text: '月に一度だけ開く迷宮。潜れば、閉鎖の日まで街へは戻れない。' }), h('div.btns', {}, has && h('button.main', { onclick: () => this.app.begin(true), text: '続きから' }), h(has ? 'button' : 'button.main', { onclick: () => { if (has && !this.confirm) { this.confirm = 1; this.render(); } else this.app.begin(false); }, text: has ? (this.confirm ? '記録を消して最初から始める' : '最初から') : '始める' }), h('button', { onclick: () => this.open('help', 'title'), text: '遊び方' })), h('p.fine', { text: '第一〜第三階層を遊べる試作版です。魔物や冒険者の判断は内蔵の判断エンジンが行い、通信や課金は発生しません。' })];
  }
  p_help() {
    const k = (a, b) => h('tr', {}, h('th', { text: a }), h('td', { text: b })), back = this.arg === 'title';
    return [this.head('遊び方'), h('div.cols', {}, h('div', {}, h('h3', { text: '目的' }), h('p', { text: '3つの封印碑を起動し、ポータルを開いて次の階層へ進みます。各階層は決まった日に閉鎖され、その時いた者は街へ強制帰還します。それまで街には戻れません。' + (nextMilestone(1) <= SPEC.IMPLEMENTED_FLOORS ? `${TUNING.MILESTONE}階層ごとの節目に着くと、次の月からそこで始められます。` : '') }), h('h3', { text: '強くなる' }), h('p', { text: 'EXPが入るのは、まだ倒したことのない種を初めて倒した時だけ。同じ魔物を倒し続けると、ごくまれに魂が落ちます。魂は固有の技と能力をくれ、持てる数はレベルと同じ。組み合わせで共鳴が起きます。' }), h('h3', { text: '相手は考えている' }), h('p', { text: '魔物も人も、傷・恐怖・性格・目的・記憶から行動を決めます。文章で話す、武器を収める、肉を投げる、踊る、脅す、見逃す。用意された選択肢の外でも試してみてください。' })), h('table', {}, h('tbody', {}, k('移動', 'WASD／左側をなぞる'), k('視点', 'マウス・右ドラッグ／右側をなぞる'), k('攻撃', '左クリック・J'), k('回避', 'Space'), k('魂の技', '1〜4'), k('調べる・話す', 'E'), k('自由に話す・動作', 'T'), k('注目の切替', 'Q・Tab'), k('武器を収める', 'F'), k('雄叫び・敵意の宣言', 'R'), k('回復薬／肉を投げる／煙玉', 'C／X／Z'), k('視点の種類', 'V'), k('魂／図鑑／地図／心の記録', 'B／N／M／L'), k('設定', 'Esc')))), h('div.btns', {}, h('button.main', { text: back ? '戻る' : '閉じる', onclick: () => (back ? this.open('title') : this.close()) }))];
  }
  p_souls(w) {
    const p = w.player, cap = SPEC.soulCap(p.level), full = p.souls.length >= cap, card = (s, acts, note) => { const S = SPECIES[s.species].soul; return h('li.soul', {}, orb(s.species), h('div', {}, h('b', { text: S.name }), h('span.tags', { text: S.tags.join('・') }), h('p', { text: `${S.skill.name}（${S.skill.cd}秒）　${S.skill.desc}` }), h('p.st', { text: statsText(S.stats) }), note), acts); };
    const res = resonanceOf(p.souls), sel = this.arg?.swap;
    return [this.head('魂', `保有 ${p.souls.length} / ${cap}（上限はレベルと同じ）`),
      p.pending.length ? h('section.pendbox', {}, h('h3', { text: '保留中の魂 — 上限のため、入れ替えるか見送るか選ぶ' }), h('ul', {}, p.pending.map((s) => card(s, h('button.main', { text: sel === s.uid ? '選択中' : '入れ替える', onclick: this.do(() => { if (!full) swapSoul(w, s.uid); else this.arg = { swap: s.uid }; }) }), h('p.fine', { text: `残り ${clock(s.until - w.time)}（実時間）` }))))) : null,
      sel && full ? h('p.ask', { text: '手放す魂を下から選んでください。手放した魂は失われます。' }) : null,
      p.souls.length ? h('ul', {}, p.souls.map((s) => card(s, sel && full ? h('button.warn', { text: 'これと入れ替える', onclick: this.do(() => { swapSoul(w, sel, s.uid); this.arg = null; }, 'soul') }) : h('button', { text: this.confirm === s.uid ? '本当に手放す' : '手放す', onclick: this.do(() => { if (this.confirm !== s.uid) { this.confirm = s.uid; return; } this.confirm = null; releaseSoul(w, s.uid); }) })))) : h('p.empty', { text: 'まだ魂がありません。同じ魔物を倒し続けると、ごくまれに落とします。倒した数が多い種ほど、わずかに落ちやすくなります。' }),
      h('h3', { text: '共鳴（同じ性質を2つ・3つ揃える）' }), h('div.res', {}, (res.length ? res : []).map((r) => h('div' + (r.lv ? '.on' : ''), {}, h('b', { text: `${r.tag} ${r.n}` }), h('span', { text: r.lv ? statsText(r.bonus, true) : `あと1つで ${statsText(RESONANCE[r.tag][2], true)}` }))), !res.length && h('p.fine', { text: '性質：' + Object.entries(RESONANCE).map(([k, v]) => `${k}＝${v.text}`).join('　') })),
      h('h3', { text: '現在の能力' }), h('p.st', { text: `最大HP ${p.maxHp}　攻撃 ${Math.round(p.atk)}　防御 ${Math.round(p.def)}　速度 ${p.spd.toFixed(1)}　会心 ${Math.round(p.crit * 100)}%　武器 +${p.weapon}　防具 +${p.armor}` })];
  }
  p_bestiary(w) {
    const p = w.player, all = Object.entries(SPECIES), n = all.filter(([k]) => p.bestiary[k]?.first).length, fl = this.arg ?? Math.max(1, p.floor);
    return [this.head('図鑑', `初討伐 ${n} / ${all.length}`), h('div.tabs', {}, [1, 2, 3].map((f) => h('button' + (f === fl ? '.on' : ''), { text: `第${f}階層`, onclick: () => { this.arg = f; this.render(); } }))), h('ul.best', {}, all.filter(([, s]) => s.floor === fl).map(([k, s]) => { const b = p.bestiary[k], q = w.floors[fl].slots; return h('li' + (b?.first ? '.done' : ''), {}, b?.seen ? orb(k) : h('i.orb.unk'), h('div', {}, h('b', { text: b?.seen ? s.name : '？？？' }), h('span.tags', { text: GRADE(s) }), h('p', { text: b?.first ? `討伐 ${b.kills}　魂の出現率 ${(soulChance(b.kills + 1, s.boss) * 100).toFixed(1)}%` : `初討伐で EXP +${SPEC.speciesExp(s.grade, s.boss)}` }), b?.learn > 0 && h('p.fine', { text: `見切り：受けるダメージ −${Math.round(b.learn * TUNING.LEARN_STEP * 100)}%（倒すと元に戻る）` }), b?.first && h('p.st', { text: `${s.soul.name}（${s.soul.tags.join('・')}）— ${s.soul.skill.name}：${s.soul.skill.desc}` }))); })), h('p.fine', { text: '倒した魔物は、ゲーム内24時間後に同じ場所へ現れます。' })];
  }
  p_map(w) {
    const p = w.player, cv = h('canvas', { width: 960, height: 960, className: 'big' }); this.app.map.draw(w, cv, { full: true, yaw: this.app.R.yaw }); const F = w.floors[p.floor];
    return [this.head(w.map.def.name, p.floor ? '歩いた場所だけが描かれる' : ''), h('div.mapwrap', {}, cv, h('div.legend', {}, h('p', {}, h('i', { style: { background: '#ffd070' } }), '封印碑'), h('p', {}, h('i', { style: { background: '#7ff0ff' } }), '起動済み'), h('p', {}, h('i', { style: { background: '#ff9a4a' } }), '野営地'), h('p', {}, h('i', { style: { background: '#9ad4ff' } }), '門・ポータル'), F && h('p.fine', { text: `宝箱 ${Object.keys(F.chests).length} / ${w.map.chests.length}` })))];
  }
  p_minds(w) {
    const p = w.player, S = w.ai.stats, L = [...w.ai.log].reverse().slice(0, 40), rel = w.npcs.filter((n) => n.mind.rel.player).map((n) => ({ n, r: n.mind.rel.player })), word = (r) => (r.anger > .5 ? '怒り' : r.fear > .5 ? '恐れ' : r.debt > .4 ? '恩義' : r.trust > .5 ? '信頼' : r.trust > .15 ? '好意' : r.trust < -.2 ? '不信' : '顔見知り');
    return [this.head('心の記録', '誰が、何を理由に、どう動いたか'), rel.length ? h('div.rels', {}, rel.map(({ n, r }) => h('div', {}, h('b', { text: n.name }), h('span', { text: word(r) }), h('p', { text: n.mind.mem.filter((m) => m.who === 'player' || m.by === 'player' || m.text).slice(-1)[0]?.text ?? n.goalText })))) : null,
      L.length ? h('ul.minds', {}, L.map((e) => h('li', {}, h('b', { text: e.name }), h('em', { text: ACT[e.act] ?? e.act }), h('p', { text: e.reason ?? '' }), e.say && h('p.q', { text: `「${e.say}」` })))) : h('p.empty', { text: 'まだ誰の判断も起きていません。' }), h('p.fine', { text: `判断 ${S.decided}件・不正として却下 ${S.rejected}件・時間切れ ${S.timeouts}件・使用中：${w.ai.provider?.name === 'http' ? '外部AI' : '内蔵エンジン'}` })];
  }
  p_shop(w, id) {
    const p = w.player, camp = id === 'camp', n = camp ? null : w.get(id); if (!camp && !n) return [this.head('店')];
    const kinds = camp ? ['potion', 'meat', 'smoke', 'weapon', 'armor'] : n.shop === 'smith' ? ['weapon', 'armor'] : n.shop === 'guild' ? [] : ['potion', 'meat', 'smoke'], up = { weapon: ['武器を鍛える', `現在 +${p.weapon}　攻撃 +4.5`], armor: ['防具を鍛える', `現在 +${p.armor}　HP +18・防御 +3`] };
    const rows = kinds.map((k) => { const c = w.priceOf(k, n), it = ITEMS[k]; return h('li', {}, h('div', {}, h('b', { text: it?.name ?? up[k][0] }), h('p', { text: it ? `${it.desc}（所持 ${p.items[k]}）` : up[k][1] })), h('button.main', { disabled: c == null || p.gold < c, text: c == null ? `最大 +${GEAR_MAX}` : `${c} G`, onclick: this.do(() => w.buy(k, camp ? 'camp' : id), 'gold') })); });
    const inn = n?.shop === 'inn', guild = n?.shop === 'guild';
    return [this.head(camp ? '野営地' : `${n.name}（${n.job}）`, `所持金 ${p.gold} G${camp ? '　持ち寄りの道具で鍛え、調合する' : ''}`), inn ? h('div.btns', {}, h('button.main', { text: '翌朝まで休む', onclick: () => { w.rest('day'); this.close(); } }), h('button', { text: this.confirm ? '本当に来月まで進める' : '次の開催（来月）まで休む', onclick: () => { if (!this.confirm && !gateClosed(w)) { this.confirm = 1; this.render(); return; } w.rest('month'); this.close(); } })) : null,
      guild ? h('div', {}, h('p', { text: '今月の迷宮の様子です。' }), h('table', {}, h('tbody', {}, [1, 2, 3].map((f) => { const F = w.floors[f], by = F.portal && (F.portal.by === 'player' ? 'あなた' : w.npcs.find((x) => x.id === F.portal.by)?.name); return h('tr', {}, h('th', { text: `第${f}階層` }), h('td', { text: f < w.startFloor ? '今月は通らなかった' : floorClosed(w, f) ? '閉鎖' : `${closeDayOf(w, f)}日目の終わりに閉鎖` }), h('td', { text: by ? `最初の開放者：${by}` : 'ポータル未開放' })); }))), h('p.fine', { text: '入れば閉鎖まで街へは戻れません。回復薬を忘れずに。野営地でも補給と強化ができます。' })) : null, h('ul.shop', {}, rows)];
  }
  p_death(w, by) { const p = w.player; return [h('h2', { text: '倒れた' }), h('p.lead', { text: `${by ?? '傷'}に敗れた` }), h('p', { text: p.floor ? `この階層の入口で目を覚まします。所持金の${TUNING.DEATH_GOLD_LOSS * 100}%を失い、ゲーム内で${TUNING.DEATH_HOURS}時間が過ぎます。魂とEXPは失いません。倒された魔物の動きを見切り、次は受けるダメージが減ります。` : '広場で目を覚まします。' }), h('p.tip', { text: this.app.tip() }), h('div.btns', {}, h('button.main', { text: '起き上がる', onclick: () => { w.respawn(); this.close(); } }))]; }
  p_return(w, f) { const p = w.player; return [h('h2', { text: `第${f}階層 閉鎖` }), h('p.lead', { text: '光に包まれ、街へ帰還した。' }), h('table', {}, h('tbody', {}, ...[['到達', `第${p.maxFloor ?? 1}階層`], ['レベル', p.level], ['初討伐', `${Object.values(p.bestiary).filter((b) => b.first).length} / 24 種`], ['見つけた魂', p.soulsFound ?? 0], ['開いたポータル', [1, 2, 3].filter((x) => w.floors[x].portal?.by === 'player').map((x) => `第${x}階層`).join('・') || 'なし']].map(([a, b]) => h('tr', {}, h('th', { text: a }), h('td', { text: b }))))), h('p', { text: `宿で休めば、次の月の迷宮が開きます。魂とレベルは引き継がれます。${startFloors(w).length > 1 ? `次は第${startFloors(w).at(-1)}階層からも始められます。` : nextMilestone(p.maxFloor ?? 1) <= SPEC.IMPLEMENTED_FLOORS ? `第${nextMilestone(p.maxFloor ?? 1)}階層まで着けば、次からはそこで始められます。` : ''}` }), h('div.btns', {}, h('button.main', { text: '街へ', onclick: () => this.close() }))]; }
  p_start(w) {
    const L = startFloors(w).slice().reverse(), go = (f) => () => { this.close(); enterDungeon(w, f); };
    return [this.head('どこから始めるか', '入ると今月は変えられない。閉鎖まで街へは戻れない'), h('ul.shop', {}, L.map((f, i) => h('li', {}, h('div', {}, h('b', { text: `第${f}階層${f === 1 ? '（最初から）' : '（節目）'}` }), h('p', { text: `${SPEC.closeDay(1)}日目に閉鎖。その先は1階層ごとに3日ずつ長く開いている${f > 1 ? `。第${f - 1}階層より手前には今月は戻れない` : ''}` })), h(i ? 'button' : 'button.main', { text: `第${f}階層へ入る`, onclick: go(f) }))))];
  }
  p_cleared(w) { const me = w.cleared?.by === 'player'; return [h('h2', { text: '第三階層 踏破' }), h('p.lead', { text: me ? 'あなたが最初に、第四階層への扉を開いた。' : `${w.npcs.find((n) => n.id === w.cleared?.by)?.name ?? '誰か'}が第四階層への扉を開いた。` }), h('p', { text: `第${w.month}月 ${Math.floor(w.cleared.day) + 1}日目。最終目標は第百階層。第四階層より先は準備中です。閉鎖の日まで、魂集めと未討伐の種を追えます。` }), h('div.btns', {}, h('button.main', { text: '続ける', onclick: () => this.close() }))]; }
  p_menu() {
    const A = this.app, s = A.set, sel = (k, t, o) => h('label', {}, h('span', { text: t }), h('select', { onchange: (e) => A.setting(k, e.target.value) }, Object.entries(o).map(([v, l]) => h('option', { value: v, text: l, selected: String(s[k]) === v })))), rng = (k, t, a, b, c) => h('label', {}, h('span', { text: t }), h('input', { type: 'range', min: a, max: b, step: c, value: s[k], oninput: (e) => A.setting(k, +e.target.value) })), chk = (k, t) => h('label', {}, h('span', { text: t }), h('input', { type: 'checkbox', checked: s[k], onchange: (e) => A.setting(k, e.target.checked) }));
    return [this.head('設定'), h('div.set', {}, sel('rig', '視点', { third: '三人称', top: '見下ろし', shoulder: '肩越し' }), sel('quality', '画質', { low: '軽い', mid: '標準', high: '高い' }), rng('sens', '視点の速さ', .3, 2.5, .1), rng('volume', '音量', 0, 1, .05), sel('scale', '文字の大きさ', { .9: '小', 1: '標準', 1.15: '大', 1.3: '特大' }), chk('invert', '上下の視点を反転'), chk('autoTurn', '移動方向・注目した相手へ視点を自動で向ける'), chk('minds', '相手の考えを頭上に表示'), chk('slow', '文章を打つ間は時間を遅くする'), chk('calm', '画面の揺れを抑える')),
      h('details', {}, h('summary', { text: '外部AIへの接続（任意）' }), h('p', { text: '空欄なら内蔵エンジンだけで動きます。自分で用意した中継サーバーのURLを入れると、重要な場面の判断だけをそこへ問い合わせます。発言の内容とゲーム内の状況がその宛先へ送られます。応答が遅い・壊れている時は自動で内蔵エンジンに戻ります。' }), h('input.url', { type: 'url', placeholder: 'http://localhost:8787/decide', value: s.ai, onchange: (e) => A.setting('ai', e.target.value.trim()) })),
      h('div.btns', {}, h('button.main', { text: '保存して続ける', onclick: () => { A.save(); this.close(); } }), h('button', { text: '遊び方', onclick: () => this.open('help') }), h('button', { text: this.confirm ? '本当に最初からやり直す' : '最初からやり直す', onclick: () => { if (!this.confirm) { this.confirm = 1; this.render(); } else A.begin(false); } }))];
  }
}
