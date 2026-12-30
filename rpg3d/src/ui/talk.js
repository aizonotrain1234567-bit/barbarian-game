// 話す・動作。時間は止まらない（設定で遅くできる）。定型文は「入力の近道」であって選択肢の全てではない。
import { h, set } from './dom.js';
import { ITEMS } from '../data/npcs.js';
const SAY = ['戦うつもりはない', '一緒に戦おう', '降伏しろ', '助けてくれ', 'ついてきて', '封印碑はどこ？', 'ここで待っていて', '見逃してやる、行け'];
const DO = ['頭を下げる', '両手を上げる', '踊る', '死んだふりをする', '指をさす', '座って休む'];
export class Talk {
  constructor(root, app) {
    this.app = app; this.mode = 'say'; this.input = h('input', { type: 'text', maxLength: 100, autocomplete: 'off', enterKeyHint: 'send', 'aria-label': '話す内容', onkeydown: (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); this.send(this.input.value); } if (e.key === 'Escape') this.close(); e.stopPropagation(); } });
    this.to = h('span.to'); this.tabs = [['say', '話す'], ['do', '動作をする']].map(([m, t]) => h('button', { text: t, onclick: () => { this.mode = m; this.render(); this.input.focus(); } })); this.quick = h('div.quick'); this.gives = h('div.quick.give');
    this.el = h('section.talk', { hidden: true, 'aria-label': '話す・動作' }, h('div.row', {}, this.tabs, this.to, h('button.x', { text: '閉じる', onclick: () => this.close() })), h('div.row', {}, this.input, h('button.main', { text: '送る', onclick: () => this.send(this.input.value) })), this.quick, this.gives); root.append(this.el);
  }
  get isOpen() { return !this.el.hidden; }
  open() { this.el.hidden = false; this.render(); if (!this.app.input.touch) this.input.focus(); this.app.onTalk(true); }
  close() { if (this.el.hidden) return; this.el.hidden = true; this.input.value = ''; this.input.blur(); this.app.onTalk(false); }
  target() { const w = this.app.w, p = w.player, L = w.target(); if (L) return L; return w.ents.filter((e) => e.mind && !e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 9).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] ?? null; }
  render() {
    const say = this.mode === 'say'; this.tabs.forEach((b, i) => b.classList.toggle('on', (i === 0) === say)); this.input.placeholder = say ? '自由に話しかける' : '例：焚き火の前で歌う'; this.quick.replaceChildren(...(say ? SAY : DO).map((t) => h('button', { text: t, onclick: () => this.send(t) }))); this.tick();
    const p = this.app.w.player, T = this.target(); const D = T?.plan?.type === 'demand' && T.plan.target === p.id && !T.plan.paid && p.gold ? T.plan.gold : 0;
    this.gives.replaceChildren(...(D ? [h('button.main', { text: p.gold >= D ? `要求の${D}Gを払う` : `有り金${p.gold}Gを渡す`, onclick: () => { this.app.w.offer(T.id, { gold: D }); this.close(); } })] : []), ...(T ? [['meat', '差し出す'], ['potion', '使ってやる']].filter(([k]) => p.items[k]).map(([k, t]) => h('button', { text: `${ITEMS[k].name}を${t}`, onclick: () => { this.app.w.offer(T.id, { item: k }); this.close(); } })) : []), ...(T ? [10, 50].filter((g) => p.gold >= g).map((g) => h('button', { text: `${g}G渡す`, onclick: () => { this.app.w.offer(T.id, { gold: g }); this.close(); } })) : []));
  }
  tick() { const T = this.target(); set(this.to, T ? `相手：${T.name}` : '近くに誰もいない'); }
  send(t) { t = t.trim(); if (!t) return this.close(); const w = this.app.w, T = this.target(); if (T && !w.player.lock) w.player.lock = T.id; w.express(t, { act: this.mode === 'do', target: T?.id }); this.app.hints.finish('talk'); this.close(); }
}
