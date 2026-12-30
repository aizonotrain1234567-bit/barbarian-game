// 頭上の名前・HP・台詞・考え、ダメージ数字。要素は使い回し、近い順に上限を設ける。
import { bar, cls, h, set } from './dom.js';
import { isHostile, stanceOf } from '../core/relations.js';
import { ACT } from './text.js';
const MAX = 14, NUM = 28;
export class Labels {
  constructor(root) {
    this.root = h('div.labels'); root.append(this.root); this.o = {}; this.showMind = true; this.n = 0;
    this.L = Array.from({ length: MAX }, () => { const say = h('p.say'), mind = h('p.th'), name = h('span'), f = h('i'), hp = h('div.lh', {}, f), el = h('div.lab', { hidden: true }, say, mind, name, hp); this.root.append(el); return { el, say, mind, name, f, hp }; });
    this.N = Array.from({ length: NUM }, () => { const el = h('div.num', { hidden: true }); this.root.append(el); return { el, t: 9 }; });
  }
  number(text, x, z, y, c) { const q = this.N[this.n = (this.n + 1) % NUM]; q.t = 0; q.x = x + (Math.random() - .5) * .7; q.z = z + (Math.random() - .5) * .5; q.y = y; q.el.textContent = text; q.el.className = 'num ' + c; q.el.hidden = false; }
  update(w, R, dt) {
    const p = w.player, t = w.time, c = []; for (const e of w.ents) { if (e.dead || e.kind === 'spirit' || (e.hide > t && e !== p)) continue; const d = Math.hypot(e.x - p.x, e.z - p.z), sp = e.speech?.until > t; if (d > (sp ? 26 : 19)) continue; if (e === p && !sp) continue; c.push([d - (sp ? 14 : 0) - (e.id === p.lock ? 30 : 0), e, d, sp]); }
    c.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < MAX; i++) {
      const L = this.L[i], q = c[i]; if (!q) { L.el.hidden = true; continue; } const [, e, d, sp] = q; const v = R.views.get(e.id), top = (e.kind === 'npc' || e === p ? 2.35 : 1.15 + e.size * 1.15 + (e.y ?? 0)) + (e.down ? -1 : 0); R.project(v?.position.x ?? e.x, top, v?.position.z ?? e.z, this.o); L.el.hidden = !this.o.ok; if (!this.o.ok) continue;
      L.el.style.transform = `translate(${this.o.x.toFixed(1)}px,${this.o.y.toFixed(1)}px)`; L.say.hidden = !sp; if (sp) set(L.say, e.speech.text);
      const me = e === p, hos = !me && isHostile(w, e, p), th = this.showMind && e.thought && t - e.thought.t < 5 ? e.thought : null, thinking = this.showMind && e.thinking && !me; L.mind.hidden = !(th || thinking); if (thinking) set(L.mind, '…'); else if (th) set(L.mind, `${ACT[th.act] ?? th.act}｜${th.reason.split('（')[0]}`);
      L.name.hidden = me || (hos && d > 12 && e.id !== p.lock); set(L.name, me ? '' : e.down ? `${e.name}（倒れている）` : e.name); cls(L.el, 'hos', hos); cls(L.el, 'ally', !me && stanceOf(w, e, 'player') === 'ally'); cls(L.el, 'npc', e.kind === 'npc'); L.hp.hidden = me || e.hp >= e.maxHp || e.boss && e.id === p.lock; bar(L.f, e.hp / e.maxHp);
    }
    for (const q of this.N) { if (q.t > .9) { if (!q.el.hidden) q.el.hidden = true; continue; } q.t += dt; R.project(q.x, q.y + q.t * 1.6, q.z, this.o); q.el.hidden = !this.o.ok; q.el.style.transform = `translate(${this.o.x.toFixed(1)}px,${this.o.y.toFixed(1)}px) scale(${1.25 - Math.min(.35, q.t * 1.6)})`; q.el.style.opacity = q.t > .55 ? 1 - (q.t - .55) / .35 : 1; }
  }
}
