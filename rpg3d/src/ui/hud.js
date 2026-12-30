import { bar, cls, h, hex, set } from './dom.js';
import { SPEC, TUNING, HOUR } from '../core/config.js';
import { SPECIES, STATUS_NAMES } from '../data/species.js';
import { ITEMS } from '../data/npcs.js';
import { isHostile, stanceOf } from '../core/relations.js';
import { floorClosed, sealsDone, sealsNeeded, secondsToClose } from '../core/season.js';
import { ACT } from './text.js';

export const clock = (s) => { const m = Math.max(0, Math.floor(s / 60)); return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60}分` : m >= 1 ? `${m}分${String(Math.floor(s % 60)).padStart(2, '0')}秒` : `${Math.max(0, Math.floor(s))}秒`; };
const meter = (c, label) => { const f = h('i'), t = h('span'); return { el: h(`div.meter.${c}`, { role: 'meter', 'aria-label': label }, f, t), f, t }; };

const phase = (d) => (d < .2 ? '朝' : d < .5 ? '昼' : d < .64 ? '夕' : '夜');
export class Hud {
  constructor(root, act) {
    this.act = act; this.hp = meter('hp', 'HP'); this.st = meter('st', 'スタミナ'); this.xp = meter('xp', 'EXP');
    this.lv = h('b.lv'); this.gold = h('span.gold'); this.stat = h('div.status'); this.soulBtn = h('button.pend', { onclick: () => act('souls'), hidden: true });
    this.me = h('section.me', { 'aria-label': 'あなたの状態' }, h('div.row', {}, this.lv, this.gold), this.hp.el, this.st.el, this.xp.el, this.stat, this.soulBtn);
    this.tn = h('b'); this.tinfo = h('span'); this.thp = meter('foe', '相手のHP'); this.tmind = h('p.mind'); this.tcon = h('p.con');
    this.tgt = h('section.target', { hidden: true, 'aria-label': '注目している相手' }, h('div.row', {}, this.tn, this.tinfo), this.thp.el, this.tmind, this.tcon);
    this.place = h('b'); this.day = h('span'); this.closeT = h('span.close'); this.goal = h('p.goal'); this.hint = h('p.hint', { hidden: true });
    this.mapSlot = h('button.mini', { onclick: () => act('map'), 'aria-label': '地図を開く' });
    this.info = h('section.info', {}, this.mapSlot, h('div.where', {}, this.place, this.day, this.closeT), this.goal, this.hint);
    this.logBox = h('div.log', { 'aria-live': 'polite' }); this.banner = h('div.banner', { hidden: true });
    this.prompt = h('button.prompt', { hidden: true, onclick: () => act('interact') }); this.chan = meter('chan', '作業'); this.chan.el.hidden = true;
    this.slots = [0, 1, 2, 3].map((i) => { const cd = h('i'), n = h('span'), k = h('kbd', { text: i + 1 }), t = h('em'); return { el: h('button.skill', { onpointerdown: (e) => { e.preventDefault(); act('skill' + i); } }, cd, k, n, t), cd, n, t }; });
    this.items = ['potion', 'meat', 'smoke'].map((id, i) => { const n = h('b'); return { id, n, el: h('button.item.' + id, { title: ITEMS[id].desc, onpointerdown: (e) => { e.preventDefault(); act(id); } }, h('kbd', { text: 'CXZ'[i] }), h('span', { text: ITEMS[id].name }), n) }; });
    this.bar = h('div.bar', {}, h('div.skills', {}, this.slots.map((s) => s.el)), h('div.items', {}, this.items.map((s) => s.el)));
    const nav = [['talk', '話す・動作', 'T'], ['souls', '魂', 'B'], ['bestiary', '図鑑', 'N'], ['minds', '心の記録', 'L'], ['menu', '設定', 'Esc']];
    this.nav = h('nav', {}, nav.map(([a, t, k]) => h('button', { onclick: () => act(a) }, t, h('kbd', { text: k }))));
    const tb = (a, t, c = '') => h('button.tb.' + (c || a), { onpointerdown: (e) => { e.preventDefault(); act(a, 'down'); }, onpointerup: () => act(a, 'up'), onpointercancel: () => act(a, 'up'), text: t });
    this.touch = h('div.touch', {}, tb('attackBtn', '攻撃', 'atk'), tb('dodge', '回避'), tb('lock', '注目'), tb('sheath', '納刀'), tb('menace', '威嚇'), tb('camera', '視点'));
    this.arrows = h('div.arrows'); this.marks = []; this.vig = h('div.vig'); this.scrim = h('div.scrim');
    root.append(this.scrim, this.vig, this.arrows, this.me, this.tgt, this.info, this.logBox, this.banner, this.prompt, this.chan.el, this.bar, this.nav, this.touch);
  }
  log(text, kind) { const e = h('p.' + (kind || 'n'), { text }); this.logBox.append(e); while (this.logBox.children.length > 6) this.logBox.firstChild.remove(); setTimeout(() => e.classList.add('old'), 7000); setTimeout(() => e.remove(), 9000); }
  clearBig() { this.queue = []; }
  big(title, sub = '', c = '', t = 2600) { this.queue ??= []; if (this.queue.length < 4) this.queue.push([title, sub, c, t]); if (!this.showing) this.#next(); }
  #next() { const q = this.queue.shift(); if (!q) { this.showing = false; this.banner.hidden = true; return; } this.showing = true; this.banner.className = 'banner ' + q[2]; this.banner.replaceChildren(h('b', { text: q[0] }), h('span', { text: q[1] })); this.banner.hidden = false; setTimeout(() => this.#next(), this.queue.length ? Math.min(1500, q[3]) : q[3]); }

  update(w, goal) {
    const p = w.player, t = w.time, need = SPEC.expToNext(p.level);
    set(this.lv, `Lv ${p.level}`); set(this.gold, `${p.gold} G`); bar(this.hp.f, p.hp / p.maxHp); set(this.hp.t, `${Math.ceil(p.hp)} / ${p.maxHp}`); bar(this.st.f, p.stamina / TUNING.PLAYER.stamina); bar(this.xp.f, p.exp / need); set(this.xp.t, `EXP ${p.exp} / ${need}`);
    set(this.stat, [...Object.keys(p.st).map((k) => STATUS_NAMES[k] ?? k), p.sheathed && '納刀中', p.hide > t && '潜伏中', p.shield && '守り', p.resting && p.floor > 0 && '休息中'].filter(Boolean).join('・')); cls(this.vig, 'on', p.hp < p.maxHp * .3 && !p.dead);
    this.soulBtn.hidden = !p.pending.length; if (p.pending.length) set(this.soulBtn, `保留中の魂 ${p.pending.length} — 残り${clock(Math.min(...p.pending.map((s) => s.until)) - t)}`);
    // 階層・日数・閉鎖
    const d = Math.floor(w.days), f = p.floor; set(this.place, w.map.def.name); set(this.day, `第${w.month}月 ${d + 1}日目・${phase(w.days % 1)}`);
    const left = f ? secondsToClose(w, f) : 0; set(this.closeT, f ? `閉鎖まで ${(left / TUNING.DAY_SECONDS).toFixed(1)}日・${clock(left)}` : floorClosed(w, 1) ? '第一階層は閉鎖済み' : `第一階層の閉鎖まで ${(secondsToClose(w, 1) / TUNING.DAY_SECONDS).toFixed(1)}日`); cls(this.closeT, 'soon', f && left < 6 * HOUR());
    set(this.goal, goal.text);
    // 注目対象
    const T = this.focus(w); this.tgt.hidden = !T;
    if (T) {
      const sp = SPECIES[T.species], st = stanceOf(w, T, 'player'), rel = T.kind === 'npc' ? T.job : `${sp.grade}等級${sp.boss ? ' 王' : ''}`; set(this.tn, T.name); set(this.tinfo, `${rel}・${T.plan?.type === 'surrender' ? '降伏' : st === 'ally' ? '同行' : st === 'truce' && T.kind !== 'npc' ? '停戦' : isHostile(w, T, p) ? '敵対' : T.kind === 'npc' ? '友好' : '中立'}`); bar(this.thp.f, T.hp / T.maxHp); set(this.thp.t, `${Math.max(0, Math.ceil(T.hp))} / ${T.maxHp}`);
      const th = T.thought && t - T.thought.t < 12 ? T.thought : null; set(this.tmind, T.thinking ? '……考えている' : th ? `${ACT[th.act] ?? th.act}：${th.reason}` : '');
      if (T.kind === 'monster') { const b = p.bestiary[T.species], c = w.contribution(T), ok = c >= TUNING.CONTRIB_THRESHOLD; set(this.tcon, (b?.first ? `討伐 ${b.kills}　魂を狙える` : `未討伐：初討伐で EXP +${SPEC.speciesExp(sp.grade, sp.boss)}`) + (c > 0 ? `　貢献 ${Math.round(c * 100)}%${ok ? '' : '（不足）'}` : '')); } else set(this.tcon, '');
    }
    // 調べる
    const i = !p.dead && !w.channel ? w.interactable() : null; this.prompt.hidden = !i; if (i) { if (!this.pk) { this.pk = h('kbd', { text: 'E' }); this.pt = h('span'); this.prompt.append(this.pk, this.pt); } set(this.pt, i.label); }
    this.chan.el.hidden = !w.channel; if (w.channel) { bar(this.chan.f, w.channel.t / w.channel.need); set(this.chan.t, w.channel.label); }
    this.slots.forEach((s, k) => { const q = p.skills[k]; s.el.hidden = k >= SPEC.soulCap(p.level); cls(s.el, 'empty', !q); if (!q) { set(s.n, '魂なし'); set(s.t, ''); bar(s.cd, 0); s.el.style.removeProperty('--c'); return; } const L = q.ready - t, T2 = q.cd * (1 - p.mods.cdr); set(s.n, q.name); set(s.t, L > 0 ? Math.ceil(L) : ''); bar(s.cd, L / T2); s.el.style.setProperty('--c', hex(SPECIES[q.species].color)); s.el.title = q.desc; });
    for (const s of this.items) { set(s.n, p.items[s.id]); cls(s.el, 'none', !p.items[s.id]); }
  }
  focus(w) { const p = w.player, L = w.target(); if (L) return L; const n = w.nearestFoe(p, 9); return n ?? null; }
  /** 画面外の目的地を縁に矢印で示す */
  markers(w, list, R) {
    const o = {}, W = R.w, H = R.h; list.forEach((m, i) => {
      const e = this.marks[i] ??= (() => { const a = h('i'), t = h('span'), el = h('div.mark', {}, a, t); this.arrows.append(el); return { el, a, t }; })(); const d = Math.hypot(m.x - w.player.x, m.z - w.player.z); e.el.hidden = d < 7; if (d < 7) return; R.project(m.x, 3.2, m.z, o);
      const mx = Math.min(70, W * .12), top = 90, bot = H - 190; let x = o.x, y = o.y, off = R.v.z >= 1 || x < mx || x > W - mx || y < top || y > bot; if (off) { const a = Math.atan2(m.x - w.player.x, m.z - w.player.z) - R.yaw, ux = -Math.sin(a), uy = -Math.cos(a), cx = W / 2, cy = (top + bot) / 2, k = Math.min((W / 2 - mx) / Math.max(1e-3, Math.abs(ux)), (bot - top) / 2 / Math.max(1e-3, Math.abs(uy))); x = cx + ux * k; y = cy + uy * k; e.a.style.transform = `rotate(${Math.atan2(uy, ux) * 57.3 + 90}deg)`; } else e.a.style.transform = 'rotate(180deg)';
      if (W > 620 && x > W - 240 && y < 330) y = 330; cls(e.el, 'off', off); cls(e.el, 'npc', m.kind === 'ally'); e.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; set(e.t, m.vague ? m.name : `${m.name} ${Math.round(d)}m`);
    }); for (let i = list.length; i < this.marks.length; i++) this.marks[i].el.hidden = true;
  }
}
export { sealsDone, sealsNeeded };
