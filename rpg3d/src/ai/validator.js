// AIの提案（内蔵・外部どちらも）を実行前に検査する。ここを通らない命令はゲームに一切影響しない。
import { clamp, dist } from '../core/rng.js';
import { isHuman, spec, stanceOf, surrendered } from '../core/relations.js';

const N = true, O = false; // target: 必須 / 任意
/** 実行可能な行動の語彙。外部AIへもこの表を渡す。 */
export const ACTIONS = {
  attack: { target: N, desc: '対象を攻撃する', dur: 30 }, pursue: { target: N, desc: '逃げる対象を追う', dur: 16 },
  flee: { target: O, desc: '対象から逃走する', dur: 12 }, hide: { target: O, desc: '物陰へ隠れる', dur: 14 },
  surrender: { target: N, desc: '武器を捨て降伏する', dur: 16 }, call: { target: O, desc: '仲間を呼ぶ', dur: 1 },
  ally: { target: N, desc: '対象と共闘し同行する', dur: 300 }, protect: { target: N, desc: '対象を庇って戦う', dur: 20 },
  truce: { target: N, desc: '停戦し手を引く', dur: 5 }, leave: { target: O, desc: 'その場を去る', dur: 10 },
  give: { target: N, desc: '金(gold)か品(item)を渡す', dur: 12 }, demand: { target: N, desc: '金(gold)を要求する', dur: 14 },
  take: { target: N, desc: '落ちている品を拾う・食べる', dur: 10 }, heal: { target: N, desc: '対象を治療する', dur: 10 },
  threaten: { target: N, desc: '警告し威嚇する', dur: 4 }, observe: { target: N, desc: '様子を見る', dur: 4 },
  lead: { target: N, desc: '対象を地点(poi)へ案内する', dur: 150 }, talk: { target: N, desc: '話すだけ', dur: 3 },
  wait: { target: O, desc: 'その場で待つ', dur: 25 }, trade: { target: N, desc: '商売をする', dur: 6 },
  betray: { target: N, desc: '隙を突いて金を奪い逃げる', dur: 12 }, none: { target: O, desc: '何もしない', dur: 0 },
};

export function cleanText(s, max = 60) {
  return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max) : '';
}

/** @returns {{ok:boolean, plan?:object, say?:string, errors:string[]}} */
export function validate(w, me, prop, trig = {}) {
  const errors = [], bad = (m) => (errors.push(m), { ok: false, errors });
  if (!prop || typeof prop !== 'object' || !prop.action || typeof prop.action !== 'object') return bad('形式不正');
  if (me.dead || me.down) return bad('行動不能');
  const steps = [];
  for (const raw of [prop.action, ...(Array.isArray(prop.then) ? prop.then.slice(0, 2) : [])]) {
    const r = checkStep(w, me, raw, trig, errors);
    if (!r) { if (!steps.length) return { ok: false, errors }; break; }
    steps.push(r);
  }
  const [head, ...rest] = steps;
  let say = cleanText(prop.say);
  if (say && !me.canSpeak && !/^[（(]|^[ァ-ヶー！？…、。\s!?]+(（.*）)?$/.test(say)) say = me.beast ? 'グルル……' : '';
  return { ok: true, plan: { ...head, next: rest, reason: cleanText(prop.reason, 80) }, say, errors };
}

function checkStep(w, me, a, trig, errors) {
  const err = (m) => { errors.push(m); return null; };
  if (!a || typeof a !== 'object' || !Object.hasOwn(ACTIONS, a.type)) return err(`未知の行動: ${String(a?.type).slice(0, 20)}`);
  const def = ACTIONS[a.type], out = { type: a.type, target: null };
  if (a.target != null) {
    if (typeof a.target !== 'string') return err('対象の型が不正');
    const t = a.type === 'take' ? w.drops.find((d) => d.id === a.target) : w.get(a.target);
    if (!t) return err('対象が存在しない');
    if (t === me) return err('自分は対象にできない');
    if (t.dead) return err('対象は既に倒れている');
    if (t.floor !== me.floor) return err('対象が別の階層にいる');
    if (dist(t, me) > 48) return err('対象が遠すぎる');
    out.target = a.target;
    const st = stanceOf(w, me, t.id);
    if (a.type === 'attack' || a.type === 'pursue') {
      if (t.down) return err('倒れた相手への追撃は不可');
      const why = ['betrayed', 'provoked', 'robbed', 'murder', 'cruelty', 'demand_refused'].includes(trig.type) && trig.by === t.id;
      if (st === 'ally' && !why) return err('矛盾: 共闘中の相手を理由なく攻撃');
      if (st === 'truce' && !why && (me.mind.traits.honor > .6 || w.time - me.mind.stance[t.id].since < 6)) return err('矛盾: 停戦した直後の攻撃');
      if (me.kind === 'monster' && t.kind === 'monster' && spec(me).tribe === spec(t).tribe && !why && stanceOf(w, t, w.player.id) !== 'ally') return err('矛盾: 同族への攻撃');
      if (me.guard === undefined && me.town && t.kind === 'npc') return err('街の住人同士は戦わない');
    }
    if (a.type === 'ally') {
      if (surrendered(me) && false) return null;
      if (me.boss) return err('階層の主は同行できない');
      if (me.town) return err('街の住人は同行できない');
      if (t.kind === 'player' && st !== 'ally' && w.companionSlots() <= 0) return err('同行者の上限');
      if (me.kind === 'monster' && t.kind === 'monster' && spec(me).tribe !== spec(t).tribe && !me.canSpeak) return err('異種の獣とは組めない');
    }
    if (a.type === 'heal') { if (!me.healer && !(me.items?.potion > 0)) return err('治療手段がない'); if (t.kind === 'monster' && stanceOf(w, me, t.id) === 'enemy') return err('敵は治療しない'); }
    if (a.type === 'give' || a.type === 'demand') {
      if (a.type === 'demand' && !me.canSpeak) return err('言葉を話せない');
      if (a.type === 'demand' && !isHuman(t)) return err('金を持たない相手');
      if (a.item != null) { if (a.type !== 'give' || !(me.items?.[a.item] > 0)) return err('持っていない品'); out.item = a.item; }
      else { const g = Math.round(Number(a.gold)); if (!Number.isFinite(g) || g <= 0) return err('金額が不正'); out.gold = a.type === 'give' ? Math.min(g, me.gold ?? 0) : clamp(g, 1, Math.min(120, Math.max(1, t.gold ?? 0))); if (out.gold <= 0) return err('金がない'); }
    }
    if (a.type === 'betray' && (me.kind !== 'npc' || t.kind !== 'player' || !(t.gold > 0))) return err('奪う対象が不正');
    if (a.type === 'trade' && (!me.merchant && !me.shop || t.kind !== 'player')) return err('商人ではない');
  } else if (def.target) return err('対象が必要');
  if (a.type === 'lead') { const p = w.map.poi[a.poi]; if (!p) return err('案内先が存在しない'); out.poi = a.poi; out.work = !!a.work && me.kind === 'npc'; if (me.boss) return err('階層の主は持ち場を離れない'); }
  out.dur = def.dur;
  return out;
}
/** 判断を待つ間に状況が変わっていないか */
export function isStale(w, me, ctx, maxAge) {
  if (me.dead || me.down || me.floor !== ctx.floor) return 'gone';
  if (w.time - ctx.t > maxAge) return 'old';
  if (Math.abs(me.hp / me.maxHp - ctx.hp) > .3) return 'hp';
  const by = ctx.by && w.get(ctx.by);
  if (ctx.by && (!by || by.dead) && ctx.by !== me.id) return 'target';
  return null;
}
