// 起動部：論理(World)・描画(Renderer)・入力(Input)・UI をつなぐ唯一の場所
import { World } from './core/world.js';
import { STEP } from './core/config.js';
import { SPECIES } from './data/species.js';
import { restore, serialize } from './core/save.js';
import { HttpProvider, LocalProvider } from './ai/providers.js';
import { Renderer } from './render/renderer.js';
import { Input } from './input/input.js';
import { Hud } from './ui/hud.js';
import { Labels } from './ui/labels.js';
import { MapView } from './ui/map.js';
import { Panels } from './ui/panels.js';
import { Talk } from './ui/talk.js';
import { Hints, objective } from './ui/guide.js';
import { play, setVolume, unlock } from './ui/audio.js';
import { h } from './ui/dom.js';

const KEY = 'barbarian3d.save', SKEY = 'barbarian3d.settings';
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem(k); } catch { /* 保存不可の環境 */ } } };
const TIPS = ['地面の赤い範囲が満ちた瞬間に攻撃が来ます。直前に回避すると当たりません。', '野営地の近くでは体力が早く戻ります。引くのも手です。', '話せる魔物は、弱ると降伏や取引に応じやすくなります。', '冒険者に頼めば一緒に戦ってくれます。ただし貢献が足りないとEXPは入りません。', '獣は肉に弱い。武器を収めて投げてみましょう。', '煙玉を使うと、周囲の敵は3秒間あなたを見失います。'];

class App {
  constructor() {
    const q = new URLSearchParams(location.search), touch = matchMedia('(pointer:coarse)').matches; this.debug = q.has('debug');
    this.set = { rig: 'third', quality: touch ? 'low' : 'mid', sens: 1, volume: .5, scale: 1, invert: false, autoTurn: true, minds: true, slow: true, calm: matchMedia('(prefers-reduced-motion:reduce)').matches, ai: '', hints: {}, ...store.get(SKEY) };
    this.cv = document.getElementById('view'); this.ui = document.getElementById('ui'); this.R = new Renderer(this.cv); this.map = new MapView(); this.input = new Input(this.cv, { on: (a, fromPanel) => this.act(a, fromPanel), enabled: () => this.playing && !this.panels.isOpen && !this.talk.isOpen });
    this.input.touch = touch; this.labels = new Labels(this.ui); this.hud = new Hud(this.ui, (a, s) => this.act(a, s)); this.hud.mapSlot.append(this.map.cv); this.talk = new Talk(this.ui, this); this.panels = new Panels(this.ui, this); this.hints = new Hints(this.set.hints, () => this.input.touch);
    this.seed = +(q.get('seed') ?? 0) || (Date.now() % 1e6) + 1; this.w = new World({ seed: this.seed }); this.acc = 0; this.ft = []; this.frames = 0; this.tipN = 0; document.body.classList.toggle('t', touch);
    for (const k of Object.keys(this.set)) this.apply(k); this.R.loadFloor(this.w); this.resize(); addEventListener('resize', () => this.resize());
    addEventListener('pointerdown', (e) => { unlock(); const t = e.pointerType === 'touch'; if (t !== document.body.classList.contains('t')) document.body.classList.toggle('t', t); this.input.touch = t; }, true); addEventListener('keydown', unlock, { once: true });
    addEventListener('visibilitychange', () => { if (document.hidden) { this.save(); this.input.clear(); } }); addEventListener('pagehide', () => this.save()); document.addEventListener('pointerlockchange', () => { if (!this.input.locked && this.playing && !this.panels.isOpen && !this.talk.isOpen) this.input.clear(); });
    this.cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.hud.big('描画が中断されました', '復帰を待っています'); }); this.cv.addEventListener('webglcontextrestored', () => { this.lost = false; });
    if (this.debug) { this.dbg = h('pre.dbg'); this.ui.append(this.dbg); globalThis.game = this; }
    this.panels.open('title'); this.last = performance.now(); requestAnimationFrame((t) => this.frame(t));
  }
  hasSave() { return !!store.get(KEY); }
  begin(cont) {
    let ok = false; if (cont) { const w = new World({ seed: this.seed }); try { ok = restore(w, store.get(KEY)); } catch { ok = false; } if (ok) this.w = w; }
    if (!ok) { this.w = new World({ seed: this.seed = (this.seed * 7919 + 13) % 1e6 }); if (cont) this.hud.big('記録を読めませんでした', '最初から始めます'); }
    this.apply('ai'); this.playing = true; this.clearedShown = !!this.w.cleared; this.w.events.length = 0; this.R.loadFloor(this.w); this.panels.close(); this.hud.big(this.w.map.def.name, this.w.player.floor ? '' : '月に一度の迷宮が開いている'); this.save(); this.cv.focus();
  }
  save() { if (this.playing && !this.w.player.dead) { this.saveOk = store.set(KEY, serialize(this.w)); if (!this.saveOk && !this.saveWarned) { this.saveWarned = true; this.hud.log('この環境では記録を保存できません', 'warn'); } } }
  setting(k, v) { this.set[k] = v; this.apply(k); store.set(SKEY, this.set); }
  apply(k) {
    const v = this.set[k]; if (k === 'rig') { this.R.setRig(v); this.input.lockMode = v !== 'top'; if (v === 'top') this.input.release(); } if (k === 'quality') { this.R.setQuality(v); if (this.R.w) this.resize(); } if (k === 'sens') this.input.sens = +v; if (k === 'invert') this.input.invert = v; if (k === 'volume') setVolume(+v); if (k === 'scale') document.documentElement.style.setProperty('--s', v); if (k === 'minds') this.labels.showMind = v;
    if (k === 'ai' && this.w) { let ok = false; try { ok = /^https?:$/.test(new URL(v).protocol); } catch { /* 空欄・不正URLは内蔵 */ } this.w.ai.setProvider(ok ? new HttpProvider(v) : new LocalProvider()); }
  }
  resize() { this.R.resize(innerWidth, innerHeight); }
  onPanel(open) { this.input.release(); if (!open) this.cv.focus(); }
  onTalk(open) { this.input.release(); if (!open) this.cv.focus(); }
  sound(n) { play(n); }
  tip() { return TIPS[this.tipN++ % TIPS.length]; }

  act(a, s) {
    const w = this.w, p = w.player, P = this.panels; if (a === 'attackBtn') { this.input.btnAttack = s === 'down'; if (s === 'down') this.input.pressed.add('attack'); return; } if (s === 'up') return;
    if (['souls', 'bestiary', 'map', 'minds', 'help', 'menu'].includes(a)) { if (!this.playing || P.sticky && P.isOpen) return; this.talk.close(); if (P.isOpen && (P.name === a || a === 'menu')) P.close(); else P.open(a); play('ui'); return; }
    if (!this.playing || P.isOpen || p.dead) return;
    if (a === 'dodge' || a.startsWith('skill')) return this.input.press(a);
    switch (a) {
      case 'interact': { const i = w.interact(); if (i?.kind === 'talk') { p.lock = i.o.id; if (i.o.shop || i.o.merchant) P.open(i.o.shop || p.floor ? 'shop' : 'shop', i.o.id); else this.talk.open(); } break; }
      case 'talk': this.talk.isOpen ? this.talk.close() : this.talk.open(); break; case 'lock': w.cycleLock(); play('ui'); break; case 'sheath': w.toggleSheath(); break; case 'menace': w.menace(); break;
      case 'potion': if (!w.useItem('potion')) play('bad'); break; case 'meat': if (!w.throwItem('meat')) play('bad'); break; case 'smoke': if (!w.useItem('smoke')) play('bad'); break;
      case 'camera': { const l = this.R.nextRig(); this.set.rig = this.R.rig.id; this.input.lockMode = this.set.rig !== 'top'; if (this.set.rig === 'top') this.input.release(); store.set(SKEY, this.set); this.hud.log('視点：' + l); break; }
    }
  }
  aim() { if (this.R.rig.id !== 'top' || this.input.touch || !this.input.mouse.seen) return this.R.yaw; const o = {}, p = this.w.player; this.R.project(p.x, 1, p.z, o); return this.R.yaw - Math.atan2(this.input.mouse.x - o.x, o.y - this.input.mouse.y); }

  events() {
    const w = this.w, p = w.player, E = w.events; if (!E.length) return; const H = this.hud, L = this.labels;
    for (const e of E.splice(0)) try {
      if (e.type === 'floor') { this.R.loadFloor(w); this.save(); H.clearBig(); if (e.floor) H.big(w.map.def.name, `${this.w.floors[e.floor].portal ? 'ポータルは開いている' : '封印碑を3つ起動せよ'}`); this.goalAt = 0; }
      this.R.consume(e, w); const T = e.id && w.get(e.id);
      switch (e.type) {
        case 'hit': if (!T) break; { const me = T === p, mine = e.src === 'player' || e.by === 'player' || me; L.number(Math.round(e.v), T.x, T.z, 1.2 + (T.size ?? 1) * .6, me ? 'hurt' : e.dot ? 'dot' : e.crit ? 'crit' : mine ? '' : 'ally'); if (!e.dot && Math.hypot(T.x - p.x, T.z - p.z) < 20) play(me ? 'hurt' : e.crit ? 'crit' : 'hit'); if (e.crit && !me && !this.set.calm) this.stop = .05; } break;
        case 'heal': if (T && e.v >= 1) L.number('+' + Math.round(e.v), T.x, T.z, 1.8, 'heal'); break; case 'evade': if (T === p) { L.number('回避', p.x, p.z, 1.8, 'heal'); play('evade'); } break;
        case 'gold': L.number(`+${e.v}G`, e.x, e.z, 1.2, 'gold'); play('gold'); break; case 'exp': H.big(`EXP +${e.v}`, e.why, '', 1700); play('exp'); break; case 'levelup': H.big(`レベル ${e.level}`, `魂の保有上限が ${e.level} に`, 'gold'); play('levelup'); break;
        case 'soul': H.big(SPECIES[e.species].soul.name, `${SPECIES[e.species].soul.skill.name} — ${SPECIES[e.species].soul.skill.desc}`, 'soul', 4200); play('soul'); break; case 'seal': play('seal'); break; case 'portalOpen': if (e.floor === p.floor) { H.big('ポータル開放', e.by === 'player' ? 'あなたが最初の開放者だ' : `${w.npcs.find((n) => n.id === e.by)?.name ?? ''}が開いた`, 'gold', 3200); play('portalOpen'); } break;
        case 'discover': H.big(e.name, '発見', '', 1700); play('discover'); break; case 'playerDeath': play('playerDeath'); this.talk.close(); setTimeout(() => { if (this.w.player.dead) this.panels.open('death', e.by); }, 900); break;
        case 'forcedReturn': this.talk.close(); play('closed'); this.panels.open('return', e.floor); break; case 'cleared': this.clearPending = w.time + 3; break; case 'chooseStart': this.talk.close(); this.panels.open('start'); break; case 'milestone': setTimeout(() => H.big(`節目　第${e.floor}階層`, '来月からここで始められる', 'gold', 3200), 2600); break; case 'openShop': this.talk.close(); this.panels.open('shop', e.id); break;
        case 'log': H.log(e.text, e.kind); break; case 'swing': case 'nova': case 'shoot': case 'shout': case 'dodge': case 'chest': case 'skill': play(e.type); break; case 'death': play('death'); break; case 'say': if (T && T !== p && Math.hypot(T.x - p.x, T.z - p.z) < 18) play('say'); break;
      }
    } catch (err) { if (!this.evErr) { this.evErr = true; console.error('演出エラー', e.type, err); } } // 演出の失敗で進行を止めない
  }
  frame(now) {
    requestAnimationFrame((t) => this.frame(t)); const raw = (now - this.last) / 1000; this.last = now; if (this.lost || document.hidden) return; const dt = Math.min(.1, Math.max(0, raw)), w = this.w, t0 = performance.now();
    const paused = !this.playing || this.panels.isOpen; let sim = 0; if (!paused) { let k = this.talk.isOpen && this.set.slow ? .2 : 1; if (this.stop > 0) { this.stop -= dt; k *= .12; } this.acc = Math.min(this.acc + dt * k, STEP * 5); const y = this.R.yaw, aim = this.aim(); while (this.acc >= STEP) { w.step(STEP, this.talk.isOpen ? { mx: 0, mz: 0 } : this.input.command(y, aim)); this.acc -= STEP; if (w.player.floor !== this.R.map.floor) { this.acc = 0; break; } } }
    this.events(); sim = performance.now() - t0; const look = this.input.look(); look.autoTurn = this.set.autoTurn && !this.input.locked && this.R.rig.id !== 'top'; { const p = w.player, L = this.set.autoTurn && p.lock ? w.get(p.lock) : null; look.lockYaw = L && !L.dead && Math.hypot(L.x - p.x, L.z - p.z) > .8 ? Math.atan2(L.x - p.x, L.z - p.z) : null; } look.calm = this.set.calm; if (!this.playing) look.lookX = 1.1;
    this.R.render(w, paused ? 1 : this.acc / STEP, dt, look); const t1 = performance.now(); if (this.playing) { this.labels.update(w, this.R, dt); if (now - (this.hudAt ?? 0) > 80) { this.hudAt = now; if (!this.goal || now - (this.goalAt || 0) > 400) { this.goalAt = now; this.goal = objective(w); } this.hud.update(w, this.goal); const dm = w.ents.find((e) => e.plan?.type === 'demand' && e.plan.target === 'player' && !e.plan.paid), hint = dm ? `${dm.name}が${dm.plan.gold}Gを要求している。${this.input.touch ? '「話す・動作」' : 'T'}で払うか、言い返すか、離れるか` : this.hints.current(w); this.hud.hint.hidden = !hint; if (hint && this.hud.hint.textContent !== hint) this.hud.hint.textContent = hint; if (this.talk.isOpen) this.talk.tick(); this.map.draw(w, this.map.cv, { yaw: this.R.yaw, marks: this.goal.marks }); this.#hintProgress(w); } this.hud.markers(w, this.goal?.marks ?? [], this.R); }
    this.ui.classList.toggle('pre', !this.playing); if (this.clearPending && w.time > this.clearPending && !this.panels.isOpen && !this.talk.isOpen) { this.clearPending = 0; this.panels.open('cleared'); }
    if (now - (this.saveAt ?? now) > 20000 || !this.saveAt) { this.saveAt = now; if (!paused) this.save(); }
    this.frames++; this.ft.push([raw * 1000, sim, performance.now() - t0]); if (this.ft.length > 240) this.ft.shift(); if (this.dbg && this.frames % 20 === 0) this.dbg.textContent = this.stats();
  }
  #hintProgress(w) { const p = w.player, H = this.hints; if (w.time - (p.moving ?? -9) < .2 && w.time - (H.at ?? 0) > 3) H.done.move ??= 1; if (p.atkAt > 0 && p.floor && w.time - p.atkAt < 1 && w.stats.kills > 0) H.finish('attack'); if (p.skills.some((s) => s.ready > 0)) H.finish('skill'); }
  perf() { const a = (i) => this.ft.reduce((s, x) => s + x[i], 0) / Math.max(1, this.ft.length); return { fps: 1000 / a(0), sim: a(1), cpu: a(2), calls: this.R.info.calls, tris: this.R.info.triangles }; }
  stats() { const f = this.perf(), s = this.w.ai.stats; return `fps ${f.fps.toFixed(0)}  sim ${f.sim.toFixed(2)}ms  cpu ${f.cpu.toFixed(1)}ms\ncalls ${f.calls}  tris ${(f.tris / 1000).toFixed(0)}k  ents ${this.w.ents.length}\nAI ${s.decided} ng${s.rejected} to${s.timeouts} q${this.w.ai.queue.length}`; }
}
try { new App(); } catch (e) { document.getElementById('ui').append(h('div.shade', {}, h('div.sheet', {}, h('h2', { text: '起動できませんでした' }), h('p', { text: 'WebGLに対応したブラウザで開いてください。' }), h('p.fine', { text: String(e?.message ?? e) })))); console.error(e); }
