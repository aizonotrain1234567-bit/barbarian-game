// 個体の心：性格・感情・関係・記憶。出来事は「害/助け/脅し/服従/贈与/奇行」といった一般次元で評価するため、
// 個別に想定していない行動でも反応が決まる。
import { clamp } from '../core/rng.js';
import { adjust, isHostile, isHuman, rel, setStance, spec, stanceOf, surrendered, tribeMood } from '../core/relations.js';

export const createMind = (traits, goal) => ({ traits, goal, emo: { fear: 0, anger: 0, joy: 0, curiosity: 0 }, rel: {}, stance: {}, mem: [], lastAsk: -99, pacified: 0, novelty: {} });

export function remember(w, me, m) {
  const M = me.mind.mem, same = M.find((x) => x.type === m.type && x.actor === m.actor && x.target === m.target && w.time - x.t < 25);
  if (same) { same.t = w.time; same.n = (same.n ?? 1) + 1; same.sal = Math.max(same.sal, m.sal); return; }
  M.push({ t: w.time, ...m });
  if (M.length > 14) { let k = 0, v = 9; M.forEach((x, i) => { const s = x.sal - (w.time - x.t) / 900; if (s < v) { v = s; k = i; } }); M.splice(k, 1); }
}
const nameOf = (w, id) => (id === w.player.id ? 'あなた' : w.get(id)?.name ?? w.npcs.find((n) => n.id === id)?.name ?? '誰か');

export function isKin(w, a, b) {
  if (!a || !b || a === b) return false;
  if (a.kind === 'monster' && b.kind === 'monster') return spec(a).tribe === spec(b).tribe;
  if (isHuman(a) && isHuman(b)) return !(a.mind && stanceOf(w, a, b.id) === 'enemy');
  return false;
}

/** 近くで起きた出来事を受け取る。返り値は AI に判断を仰ぐ重要度（0なら不要）。 */
export function perceive(w, me, ev) {
  const T = me.mind.traits, E = me.mind.emo, A = ev.actor, X = ev.target, tag = ev.tags ?? {};
  const self = X === me, kin = X && !self && (isKin(w, me, X) || stanceOf(w, me, X.id) === 'ally'), foe = X && !self && !kin && isHostile(w, me, X);
  const actorAlly = stanceOf(w, me, A.id) === 'ally', R = rel(me, A.id);
  let sal = 0, trig = ev.type, val = 0, nov = 1;
  const harm = tag.harm ?? 0, help = tag.help ?? 0;

  if (ev.type === 'death') {
    if (kin) {
      const k = isHuman(me) ? .6 : .35 + T.loyal * .4;
      E.anger = clamp(E.anger + k * .5 * (.4 + T.aggr)); E.fear = clamp(E.fear + (1 - T.brave) * .35);
      adjust(me, A.id, { anger: k * .5, trust: -k * .6, fear: (1 - T.brave) * .4 });
      val = -1; sal = .55 + T.loyal * .2; trig = 'ally_died';
      if (isHuman(X) && isHuman(A)) { sal = 1; trig = 'murder'; adjust(me, A.id, { trust: -1, anger: .7, fear: .4 }); }
      if (me.kind === 'monster' && A.kind === 'player') me.mind.witness = { kind: ev.cruel ? 'cruel' : 'kill', t: w.time };
    } else if (foe) { adjust(me, A.id, { trust: isHuman(me) ? .06 : .12 }); val = .4; }
    if (ev.cruel && !kin) { adjust(me, A.id, { trust: -.25 * (T.kind + T.honor), fear: .15 }); if (isHuman(me)) { sal = Math.max(sal, .3 + T.kind * .35); trig = 'cruelty'; } val = -.5; }
  } else if (ev.type === 'attack') {        // 停戦破り・人への攻撃・中立者への先制など、態度が変わる攻撃
    if (self) { adjust(me, A.id, { trust: -.5, anger: .5 }); sal = ev.betray ? 1 : .7; trig = ev.betray ? 'betrayed' : 'provoked'; val = -1; setStance(w, me, A.id, 'enemy', 90); }
    else if (kin) { adjust(me, A.id, { trust: -.35, anger: .3 * T.loyal + .1 }); sal = isHuman(me) ? .85 : .4 * T.loyal; trig = 'kin_attacked'; val = -.8; }
    else if (ev.betray) { adjust(me, A.id, { trust: -.3 }); val = -.5; sal = isHuman(me) ? .4 : 0; trig = 'cruelty'; }
  } else if (ev.type === 'speech' || ev.type === 'gesture') {
    const f = ev.interp.feats, heard = self || !X;
    const nk = ev.interp.act ?? ev.interp.topic ?? ev.type, n = (me.mind.novelty[nk] = (me.mind.novelty[nk] ?? 0) + 1);
    nov = 1 / Math.sqrt(n);
    if (heard) {
      const c = me.canSpeak || ev.type === 'gesture' ? 1 : .25; // 獣に言葉は届きにくいが、声色と態度は伝わる
      const w1 = (k, v) => (f[k] ?? 0) * v * c / Math.sqrt(n);
      adjust(me, A.id, { trust: w1('praise', .12) + w1('apology', .10) + w1('thanks', .08) + w1('greet', .05) + w1('truce', .10) + w1('calm', .1) - w1('insult', .22) - w1('threat', .15) - w1('demand', .2), anger: w1('insult', .35 * (.5 + T.aggr)) + w1('threat', .25 * T.brave) - w1('apology', .25) - w1('truce', .12) - w1('calm', .12), fear: w1('threat', .45 * (1 - T.brave) * (A.level ? clamp(.5 + A.level * .15) : 1)) });
      E.curiosity = clamp((f.odd ?? 0) * T.curious / Math.sqrt(n));
      sal = self ? .9 : .5; if (n > 6 && !f.threat && !ev.interp.command) sal *= .5; trig = ev.type === 'speech' ? 'addressed' : 'gesture'; val = (f.praise || f.truce || 0) - (f.insult || f.threat || 0);
    }
  } else if (ev.type === 'gift' || ev.type === 'heal' || ev.type === 'rescue' || ev.type === 'spare') {
    if (self) {
      const g = help * (ev.type === 'gift' ? .5 + T.greed * .5 : 1);
      adjust(me, A.id, { trust: g * .6, debt: g * .8, anger: -g * .7, fear: -g * .4 }); E.joy = clamp(E.joy + g); E.anger = clamp(E.anger - g * .6); E.fear = clamp(E.fear - g * .3);
      val = help; sal = .85; trig = { gift: 'gift', heal: 'healed', rescue: 'rescued', spare: 'spared' }[ev.type];
    } else if (kin) { adjust(me, A.id, { trust: help * .35 * (.4 + T.loyal), anger: -help * .3 }); val = help * .6; sal = isHostile(w, me, A) ? .45 : .15; trig = 'kin_helped'; }
    else if (foe && isHuman(me) && ev.type !== 'spare') { val = -.1; sal = .25 * T.curious; trig = 'odd_mercy'; }
  } else if (ev.type === 'theft') {
    if (self || kin) { adjust(me, A.id, { trust: -.4, anger: .4 }); sal = .8; trig = 'robbed'; val = -.7; }
  } else if (ev.type === 'call') {          // 救援要請
    if (isKin(w, me, A) || actorAlly || (isHuman(me) && isHuman(A))) { me.mind.alarm = { foe: X?.id, t: w.time, x: A.x, z: A.z }; sal = .55; trig = 'called'; val = -.2; }
  } else if (ev.type === 'yield') {         // 誰かが降伏した
    if (self) { sal = .9; trig = 'they_yield'; val = .3; } else if (isKin(w, me, A)) { E.fear = clamp(E.fear + .25 * (1 - T.brave)); sal = .35; trig = 'kin_yield'; val = -.3; } else if (isHuman(me) && kin) { sal = .4; trig = 'they_yield'; val = .1; }
  } else if (ev.type === 'odd') { E.curiosity = clamp((tag.odd ?? .5) * T.curious); sal = .35 * T.curious; trig = 'odd'; }
  else if (ev.type === 'achieve') { adjust(me, A.id, { trust: .04 }); val = .2; }

  if (Math.abs(val) > .15 || sal > .5) remember(w, me, { type: trig, actor: A.id, target: X?.id, val, sal: Math.max(Math.abs(val), sal), text: describe(w, me, ev, trig) });
  return { sal, trig, nov };
}
function describe(w, me, ev, trig) {
  const a = nameOf(w, ev.actor.id), x = ev.target === me ? '自分' : ev.target ? nameOf(w, ev.target.id) : '';
  return { ally_died: `${a}が仲間の${x}を殺した`, murder: `${a}が${x}を手にかけた`, cruelty: `${a}が無抵抗の${x}を襲った`, betrayed: `${a}に裏切られた`, provoked: `${a}に襲われた`, kin_attacked: `${a}が仲間の${x}を襲った`, addressed: `${a}に「${ev.interp?.text}」と言われた`, gesture: `${a}が${ev.interp?.text}`, gift: `${a}から贈り物をもらった`, healed: `${a}に傷を癒された`, rescued: `${a}に命を救われた`, spared: `${a}に見逃された`, kin_helped: `${a}が仲間の${x}を助けた`, robbed: `${a}に奪われた`, called: `${a}に助けを求められた`, they_yield: `${a}が降伏した`, kin_yield: `仲間の${a}が降伏した`, odd: `${a}が奇妙な行動をした` }[trig] ?? `${a}: ${ev.type}`;
}

/** ダメージ1回ごとの軽い感情更新（AIは呼ばない）。閾値越えだけ重要度を返す。 */
export function onHurt(w, me, src, pct, before) {
  const T = me.mind.traits, E = me.mind.emo, after = me.hp / me.maxHp;
  E.anger = clamp(E.anger + pct * (.5 + T.aggr) * .9); E.fear = clamp(E.fear + pct * (1.25 - T.brave) * (1.4 - after));
  if (src) adjust(me, src.id, { anger: pct * .8, trust: -pct * .6, fear: pct * (1 - T.brave) * .8 });
  if (src && stanceOf(w, me, src.id) !== 'ally') setStance(w, me, src.id, 'enemy', 60);
  for (const [th, s] of [[.5, .5], [.25, .85]]) if (before >= th && after < th && after > 0) return { sal: s, trig: th === .5 ? 'hp_half' : 'hp_critical' };
  return null;
}
export function decay(me, dt) {
  const E = me.mind.emo, k = dt * .035;
  for (const e in E) E[e] = Math.max(0, E[e] - k * (e === 'curiosity' ? 3 : 1));
}
/** 生き残った目撃者が仲間に伝えると、部族の評判が変わる */
export function spreadRumor(w, me) {
  const x = me.mind.witness; if (!x || w.time - x.t < 6) return;
  me.mind.witness = null;
  const m = tribeMood(w, spec(me).tribe);
  if (x.kind === 'cruel') { m.anger = clamp(m.anger + .16); m.fear = clamp(m.fear + .1); m.trust = clamp(m.trust - .2, -1); }
  else if (x.kind === 'mercy') { m.trust = clamp(m.trust + .16, -1); m.anger = clamp(m.anger - .12); }
  else { m.anger = clamp(m.anger + .025); m.fear = clamp(m.fear + .03); }
}
export { surrendered };
