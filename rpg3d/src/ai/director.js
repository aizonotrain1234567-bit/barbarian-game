// AI呼び出しの司令塔。重要な場面だけを受け付け、優先度・同時数・回数上限・タイムアウト・遮断器で負荷と遅延を抑える。
// 判断を待つ間もゲームは止まらず、個体はエンジン側の本能（交戦・退避・注視）で動き続ける。
import { TUNING } from '../core/config.js';
import { clamp, dist } from '../core/rng.js';
import { rel } from '../core/relations.js';
import { interpret, nameTable } from './language.js';
import { LocalProvider } from './providers.js';
import { buildSituation } from './situation.js';
import { cleanText, isStale, validate } from './validator.js';
import { startPlan } from './executor.js';

export class Director {
  constructor(provider = new LocalProvider(), now = () => performance.now()) {
    this.local = new LocalProvider(); this.now = now; this.queue = []; this.inbox = []; this.active = 0; this.calls = [];
    this.fails = 0; this.openUntil = 0; this.log = []; this.epoch = 0;
    this.stats = { requests: 0, decided: 0, remote: 0, timeouts: 0, errors: 0, rejected: 0, stale: 0, fallback: 0, dropped: 0, merged: 0 };
    this.setProvider(provider);
  }
  setProvider(p) { this.provider = p; this.fails = 0; this.openUntil = 0; }

  request(w, me, trig) {
    if (!me.mind || me.dead || me.down || !(trig.sal > .3)) return false;
    const A = TUNING.AI, urgent = trig.sal >= .8;
    this.stats.requests++;
    const q = this.queue.find((r) => r.me === me);
    if (q) { this.stats.merged++; if (trig.sal >= q.trig.sal) { q.trig = trig; q.at = w.time; } return true; }
    if (me.thinking && !urgent) { this.stats.merged++; return false; }
    if (!urgent && w.time - me.mind.lastAsk < A.ACTOR_COOLDOWN) return false;
    if (urgent && w.time - me.mind.lastAsk < .6) { this.stats.merged++; if (!me.retry || trig.sal >= me.retry.sal) me.retry = trig; return false; }
    this.queue.push({ me, trig, at: w.time, floor: me.floor });
    if (this.queue.length > A.QUEUE_MAX) { this.#sort(w); this.queue.pop(); this.stats.dropped++; }
    return true;
  }
  #prio = (w, r) => r.trig.sal + (r.trig.by === w.player.id ? .3 : 0) - clamp(dist(r.me, w.player) / 60) * .5;
  #sort(w) { this.queue.sort((a, b) => this.#prio(w, b) - this.#prio(w, a)); }

  remoteReady() {
    const A = TUNING.AI, t = this.now();
    this.calls = this.calls.filter((c) => t - c < 60000);
    return !this.provider.sync && t >= this.openUntil && this.active < A.MAX_CONCURRENT && this.calls.length < A.PER_MINUTE;
  }

  tick(w) {
    const A = TUNING.AI;
    for (const r of this.inbox.splice(0)) this.#settle(w, r);
    if (!this.queue.length) return;
    this.#sort(w);
    for (let n = 0; n < A.MAX_PER_TICK && this.queue.length; n++) {
      const r = this.queue.shift(), me = r.me;
      if (me.dead || me.down || me.floor !== r.floor || w.time - r.at > 5 || !w.get(me.id)) continue;
      me.mind.lastAsk = w.time;
      const S = buildSituation(w, me, r.trig);
      if (!S.options.length) continue;
      const ctx = { me, trig: r.trig, S, t: w.time, floor: me.floor, hp: me.hp / me.maxHp, by: r.trig.by, epoch: this.epoch };
      // 外部AIは「本当に大事な場面」だけ。残りと待ち行列超過は内蔵エンジンが即答する
      if (r.trig.sal >= .5 && this.remoteReady()) this.#callRemote(w, ctx); else this.#applyLocal(w, ctx);
    }
  }
  #callRemote(w, ctx) {
    const A = TUNING.AI, ac = new AbortController(), epoch = this.epoch;
    this.active++; this.calls.push(this.now()); this.stats.remote++; ctx.me.thinking = w.time;
    let done = false, timer;
    const fin = (r) => { if (done) return; done = true; clearTimeout(timer); this.active--; if (epoch === this.epoch) this.inbox.push({ ctx, ...r }); };
    timer = setTimeout(() => { this.stats.timeouts++; ac.abort(); fin({ err: 'timeout' }); }, A.TIMEOUT_MS);
    Promise.resolve().then(() => this.provider.decide(ctx.S, { signal: ac.signal })).then((prop) => fin({ prop }), (e) => { if (!done) this.stats.errors++; fin({ err: String(e?.message ?? e) }); });
  }
  #settle(w, { ctx, prop, err }) {
    const A = TUNING.AI, me = ctx.me; me.thinking = 0;
    if (err) { if (++this.fails >= A.BREAKER_FAILS) { this.openUntil = this.now() + A.BREAKER_SECONDS * 1000; this.fails = 0; } }
    else this.fails = 0;
    const stale = isStale(w, me, ctx, A.STALE_SECONDS);
    if (stale === 'gone') { this.stats.stale++; return; }
    if (!err && !stale) {
      const v = validate(w, me, prop, ctx.trig);
      if (v.ok) return this.#commit(w, ctx, v, prop, this.provider.name);
      this.stats.rejected++; this.#note(w, ctx, 'rejected', v.errors.join(' / '));
    } else if (stale) this.stats.stale++;
    this.stats.fallback++;
    const by = ctx.trig.by && w.get(ctx.trig.by); if (ctx.trig.by && !by) return;
    this.#applyLocal(w, { ...ctx, S: buildSituation(w, me, ctx.trig) });
  }
  #applyLocal(w, ctx) {
    const prop = this.local.decide(ctx.S);
    let v = validate(w, ctx.me, prop, ctx.trig);
    if (!v.ok) { // 内蔵の提案が弾かれたら、その選択肢を除いて一度だけ再検討
      this.stats.rejected++; this.#note(w, ctx, 'rejected', v.errors.join(' / '));
      const S = { ...ctx.S, options: ctx.S.options.filter((o) => o.type !== prop.action.type || o.target !== prop.action.target) };
      if (!S.options.length) return;
      const p2 = this.local.decide(S); v = validate(w, ctx.me, p2, ctx.trig); if (!v.ok) return;
      return this.#commit(w, ctx, v, p2, 'local');
    }
    this.#commit(w, ctx, v, prop, 'local');
  }
  #commit(w, ctx, v, prop, src) {
    const me = ctx.me; this.stats.decided++;
    if (v.plan.type !== 'none') startPlan(w, me, { ...v.plan, source: src, trig: ctx.trig });
    if (v.say) w.say(me, v.say);
    this.#note(w, ctx, v.plan.type, v.plan.reason, v.plan.target, v.say, src);
  }
  #note(w, ctx, act, reason, target, say, src) {
    const e = { t: w.time, id: ctx.me.id, name: ctx.me.name, trig: ctx.trig.type, text: ctx.trig.text, act, target, reason, say, src };
    if (act !== 'none') ctx.me.thought = { act, reason, t: w.time };
    this.log.push(e); if (this.log.length > 80) this.log.shift();
  }
  /** 階層移動など：古い応答を捨てる */
  reset() { this.epoch++; this.queue.length = 0; this.inbox.length = 0; }
}

/** プレイヤーの自由な発言・動作を、近くの全員が知覚できる出来事に変える */
export function playerExpress(w, text, { act = false, target = null } = {}) {
  text = cleanText(text, 100); if (!text) return null;
  const p = w.player, it = interpret(text, { act, names: nameTable(w) });
  const isAct = !!it.act;
  if (it.act === 'disarm') p.sheathed = true;
  if (isAct) { p.pose = { act: it.act, until: w.time + 2.5 }; }
  w.say(p, isAct && !/^[（(]/.test(text) ? `（${text}）` : text);
  const aim = target && w.get(target);
  // 名前を呼べばその相手に向く
  const named = it.mention?.kind === 'entity' ? w.get(it.mention.id) : null;
  const R = it.feats.loud ? 20 : 13;
  const hear = w.near(p.x, p.z, R).filter((e) => e.mind && !e.dead && !e.down && dist(e, p) <= R).sort((a, b) => dist(a, p) - dist(b, p));
  const X = (named && hear.includes(named) ? named : null) ?? (aim && hear.includes(aim) ? aim : null);
  const ev = { type: isAct ? 'gesture' : 'speech', actor: p, target: X, x: p.x, z: p.z, radius: R, interp: it, tags: it.feats };
  w.percept(ev, { feats: it.feats, command: it.command, act: it.act, mention: it.mention, text, topic: it.topic, unknown: it.unknown });
  return { interp: it, heard: hear.length, target: X };
}
export { rel };
