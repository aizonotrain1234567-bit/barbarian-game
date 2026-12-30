// 内蔵の判断エンジン（オフライン・無料）。状況JSONだけを読み、実行可能な行動の効用を比べて1つ提案する。
// 個別イベントごとの台本ではなく、危険度・感情・関係・性格・記憶の合成で決めるため、未知の行動にも同じ式で答える。
// 外部の生成AIと同じ入出力：decide(situation) → { action:{type,target,...}, say, reason, then? }
import { compose } from './language.js';
import { reply } from './topics.js';
import { SPECIES } from '../data/species.js';

const C = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function scoreOptions(S) {
  const { actor: A, state: Q, trigger: G } = S, T = A.traits, E = A.emotion, F = { ...(G.feats ?? {}) };
  if (G.nov < 1) for (const k of ['odd', 'calm', 'truce', 'greet', 'distract', 'awe', 'loss']) if (F[k]) F[k] *= G.nov * G.nov; // 同じ手は二度三度と通じない
  const P = Object.fromEntries(S.people.map((p) => [p.id, p])), foes = S.people.filter((p) => p.relation === 'foe');
  const mem = (type, actor) => S.memories.filter((m) => m.type === type && (!actor || m.actor === actor)).reduce((s, m) => s + Math.min(3, m.n), 0);
  const D = Q.danger, hurt = 1 - A.hp, cur = Q.plan;
  const lang = A.canSpeak ? 1 : A.beast ? .45 : .25; // 言葉そのものの効き目
  const out = [];
  for (const o of S.options) {
    const p = P[o.target], why = []; let u = 0;
    const add = (v, r) => { if (!v) return; u += v; if (Math.abs(v) >= .12 && r) why.push([v, r]); };
    const trust = p?.trust ?? 0, anger = p?.anger ?? 0, fear = Math.max(E.fear, p?.fear ?? 0), debt = p?.debt ?? 0;
    const bound = p && (p.stance === 'ally' || p.stance === 'truce');
    const cruel = p ? mem('cruelty', p.id) + mem('betrayed', p.id) * 2 + mem('murder', p.id) * 3 : 0, mercy = p ? mem('spared', p.id) + mem('rescued', p.id) + mem('healed', p.id) : 0;
    const isBy = o.target === G.by;
    switch (o.type) {
      case 'attack':
        add(.12 + T.aggr * .3, '攻撃的な性格'); add(anger * .55 + E.anger * .25, '怒り'); add((.5 - D) * .55, D < .5 ? '優勢' : '劣勢'); add(-fear * .4, '恐れ'); if (o.ordered) add(.35 + trust * .3 + Math.max(0, (P[G.by]?.trust ?? 0)) * .4, '頼まれた相手');
        add(-Math.max(0, trust) * 1.1 - debt * .6, '信頼・恩がある'); if (p.relation !== 'foe') add(-.35, '敵ではない');
        if (p.yielding) add(-.15 - T.honor * .5 - T.kind * .4, '相手は降伏している');
        if (bound) add(-.35 - T.honor * .4, '約束がある'); if (Q.cornered) add(.4, '逃げ場がない'); if (p.relation === 'foe') add(T.brave * T.honor * .38, '誇り');
        if (p.sheathed && p.hp > 0) add(-.12 - T.honor * .3 - T.kind * .12, '相手は武器を収めている');
        if (['betrayed', 'provoked', 'murder', 'robbed', 'kin_attacked'].includes(G.type) && isBy) add(.4, '許せない');
        if (G.type === 'ally_died' && isBy) add(.15 + T.loyal * .2, '仲間の仇');
        if (G.type === 'demand_refused' && isBy) add(.45, '要求を断られた');
        if (F.insult && isBy) add(.25 * T.brave + .1, '侮辱された'); if (F.threat && isBy) add(.3 * T.brave - .15, '脅された');
        if (F.truce && isBy) add(-.25 * lang - T.honor * .1, '停戦の申し出'); if (F.submit && isBy) add(-.2 * lang - T.kind * .2, '命乞い'); if (G.act && G.nov < .75 && isBy) add((1 - G.nov) * .4, 'からかわれている'); if (F.calm && isBy) add(-.2, '敵意が見えない');
        if (F.odd && isBy) add(-.35 * T.curious * E.curiosity * 1.6, '相手の様子が奇妙'); if (F.distract && isBy) add(-.3 * F.distract, '気を取られた'); if (F.awe && isBy) add(F.awe * (T.brave * T.honor - .45) * .5, '不遜な物言い'); if (F.loss && isBy) add(F.loss * (Q.bossDown ? T.loyal * T.brave * .5 - .15 : -.12), '主を侮辱された'); if (A.boss) add(.15, '王の矜持'); if (A.merchant || (A.healer && p.kind !== 'monster')) add(-.3, '戦いは本分でない');
        if (A.kind === 'npc' && p.kind === 'player') add(-.25, '人を襲うのは重罪');
        if (foes.length > 1 && p.id === foes[0].id) add(.05); break;
      case 'pursue': add(.1 + T.aggr * .35, '獲物を追う性分'); add(anger * .5, '怒り'); add(-D * .4 - fear * .4, '深追いは危険'); add(-T.kind * .3 - debt * .5, '見逃してもよい'); break;
      case 'flee':
        add((D - .44) * 1.9 * (1.15 - T.brave * .75), '勝ち目が薄い'); add(fear * .5, '恐怖'); add(hurt * .18, '深手'); if (Q.cornered) add(-.6, '逃げ場がない');
        if (Q.slower) add(-.14, '相手の方が速い'); if (A.boss) add(-.45, '王の矜持'); add(-T.honor * T.brave * .42, '誇り'); if (F.threat && isBy) add(.3 * (1 - T.brave), '脅し');
        if (S.people.some((x) => ['ally', 'kin'].includes(x.relation) && x.hp < .4)) add(-T.loyal * .22, '仲間を置いて行けない');
        if (G.command === 'flee' && isBy) add(.25 + trust * .3, '逃げろと言われた'); if (F.warn && isBy) add(.18 + trust * .3 - T.cunning * .1, '警告'); if (F.loss && isBy && Q.bossDown) add(F.loss * (1.1 - T.brave) * .8, '主を失った'); if (F.awe && isBy) add(F.awe * Math.max(0, .5 - T.brave * .4 - T.cunning * .35) * lang, '天罰が怖い'); if (!foes.length) add(-.35); if (cur?.type === 'flee') add(.12); if (p && p.relation !== 'foe') add(-Math.max(0, trust)); break;
      case 'surrender':
        add(D * 1.25 - .5, '勝ち目がない'); add(hurt * .3, '深手'); add(fear * .3, '恐怖'); if (Q.cornered) add(.3, '逃げ場がない'); if (Q.slower) add(.12, '逃げ切れない');
        add(-T.brave * .3 - T.aggr * .15 - T.brave * T.honor * .32, '戦意'); add(-anger * .25, '怒り'); add(mercy * .3, '以前見逃してくれた'); add(-cruel * .4, '無抵抗の者を殺す相手'); if (A.boss) add(-.3, '王の矜持');
        if (A.hp > .55) add(F.threat && !G.act ? -.08 : -.34); if (F.threat && isBy) add(.28 * lang * (1 - T.brave * .5), '脅し'); if (G.command === 'yield' && isBy) add((hurt - .3) * .8 * lang, '降伏を迫られた'); if (!A.canSpeak && !A.beast) add(-.25); if (!p || p.relation !== 'foe') add(-.3); break;
      case 'call': add(.05 + D * .45, '一人では厳しい'); add(T.loyal * .2, '仲間への信頼'); if (['ally_died', 'provoked', 'murder', 'robbed', 'kin_attacked', 'betrayed'].includes(G.type)) add(.18, '皆に知らせねば'); if (S.memories.some((m) => m.type === 'self_call' && m.ago < 25)) add(-.9); if (!foes.length && !['robbed', 'murder', 'kin_attacked'].includes(G.type)) add(-.6); if (A.boss) add(-.1); break;
      case 'hide': add(D * .5 + T.cunning * .25 - .15, '身を隠して様子を見る'); add(-T.brave * .3); if (['addressed', 'gesture'].includes(G.type) && !F.warn && G.command !== 'hide') add(-.35); if (G.command === 'hide') add(.35 + trust * .3, '隠れろと言われた'); if (!foes.length && !F.warn) add(-.4); break;
      case 'truce':
        add(-.05 + T.kind * .28 - T.aggr * .22, '穏やかな性格'); add(trust * .5 + debt * .5, '信頼・恩'); add(D * .22, '戦えば損'); add(-anger * .55 - E.anger * .2, '怒り'); add(-cruel * .3, '信用できない');
        if (isBy) { add((F.truce ?? 0) * .55 * lang + (F.apology ?? 0) * .25 * lang, '停戦の申し出'); add((F.submit ?? 0) * (.2 + T.kind * .3) * Math.max(.6, lang), '命乞い'); add((F.offer ?? 0) * T.greed * .3 * lang, '見返り'); add((F.calm ?? 0) * .35, '敵意が見えない'); add((F.awe ?? 0) * Math.max(0, 1.5 - T.brave * 1.3 - T.cunning * .5) * lang, '神威を恐れた'); if (Q.bossDown) add((F.loss ?? 0) * .45, '戦う理由を失った'); }
        if (p.sheathed) add(.12 + T.honor * .28, '武器を収めている'); if (p.yielding || G.type === 'they_yield') add(.2 + T.honor * .3 + T.kind * .2, '相手は降伏した');
        if (['gift', 'healed', 'spared', 'rescued', 'paid'].includes(G.type)) add(.35, '恩を受けた'); if (G.type === 'kin_helped') add(.2 + T.loyal * .15, '仲間を助けてくれた'); if (['ally_died', 'provoked', 'betrayed'].includes(G.type)) add(-.4);
        if (p.relation !== 'foe' && p.trust >= 0 && !anger) add(-.3); if (p.stance === 'ally') add(-.5); break;
      case 'ally': {
        const shared = foes.filter((f) => f.id !== o.target && (f.attackedBy || f.fighting)).length;
        add(-.28 + trust * .75 + debt * .55, trust + debt > .2 ? '信頼・恩' : 'まだ信頼が足りない'); if (o.asked) add(.3 * lang, '誘われた'); if (o.asked && p.kind === 'player') add(T.kind * .12 + T.curious * .08);
        if (shared) add(.28 + D * .2, '共通の敵がいる'); add(-anger * .8, '怒り'); add(-cruel * .4, '信用できない'); if (A.kind === 'npc') add(.18, '同じ冒険者'); if (A.boss) add(-.45, '王は従わぬ');
        if (isBy) { add((F.offer ?? 0) * T.greed * .35, '報酬'); add((F.insult ?? 0) * -.4); add((F.threat ?? 0) * (T.brave < .4 ? .12 : -.3), '脅し'); }
        if (o.against && SPECIES[o.against] && A.species && SPECIES[A.species].tribe === SPECIES[o.against].tribe) add(-T.loyal * .9, '同族は討てない'); else if (o.against && o.asked) add(.1, '狙う相手が明確');
        if (['rescued', 'healed'].includes(G.type)) add(.25 * T.loyal + .12, '救われた'); if (G.type === 'spared') add(.2 * T.honor, '見逃された');
        if (p.relation === 'foe' && !o.asked && !debt) add(-.4); if (S.companionSlots <= 0) add(-1.5, '同行者が多すぎる'); if (p.stance === 'ally') add(o.asked ? .4 : -.2); if (A.merchant) add(-.3, '商売がある'); if (A.job && ['鍛冶屋', '宿屋の主人', 'ギルド受付', '道具屋', '衛兵'].includes(A.job)) add(-2, '街での仕事がある'); break;
      }
      case 'protect': add(-.05 + T.loyal * .35 + T.kind * .2, '仲間を守る'); add(-D * .3 * (1 - T.brave), '自分も危ない'); if (p.hp < .4) add(.15, '仲間が瀕死'); if (G.command === 'protect') add(.3, '頼まれた'); if (p.relation === 'ally') add(.15); if (A.healer) add(-.15); break;
      case 'heal': add(.12 + T.kind * .4 + (A.healer ? .25 : -.1), '治療できる'); add((1 - p.hp) * .35, '傷が深い'); if (p.down) add(.35, '倒れている'); if (G.command === 'heal' && isBy) add(.3, '頼まれた'); add(-D * .25); add(trust * .2 - anger * .7); if (p.relation === 'neutral' && p.kind === 'monster') add(-.7); break;
      case 'give': add(-.12 - T.greed * .35 + T.kind * .1); if (o.gold) { add(D * .55 + fear * .2 - T.honor * T.brave * .4, '命には代えられない'); if (F.demand && isBy) add(.25 + fear * .3 - T.brave * .2, '要求された'); if (p.relation !== 'foe') add(-.5); if (debt > .3) add(.2, '恩返し'); } else { add(.2 + T.kind * .25 + trust * .4 + debt * .3, '助けたい'); if (p.relation === 'foe') add(-.9); } if (A.boss) add(-.4); break;
      case 'demand': add(-.2 + T.greed * .42 + T.cunning * .15, '強欲'); add(-T.honor * .35 - T.kind * .25, '良心'); add(-D * .25); if (p.yielding || F.submit || G.type === 'they_yield') add(.4, '相手は弱っている'); if (F.offer && isBy) add(.2, '見返りの話'); if (F.apology) add(.1); if (A.kind === 'npc') add(-.3); if (p.relation !== 'foe') add(-.25); add(-Math.max(0, trust) * .6 - debt); if (['betrayed', 'provoked', 'ally_died'].includes(G.type)) add(-.3); break;
      case 'threaten': add(.06 + T.brave * .15 + T.aggr * .12, '縄張り意識'); add(anger * .25); if (p.relation === 'foe' && Q.inCombat) add(-.3); add(-D * .3 - Math.max(0, trust) * .7); if (['provoked', 'cruelty', 'demand_refused'].includes(G.type)) add(.12, '警告すべき'); if ((F.threat || F.insult || F.demand) && isBy) add(.3 * T.brave, '売り言葉'); if (F.offer || F.praise || F.greet || F.truce) add(-.2); if (F.awe && isBy && p.relation === 'foe') add(F.awe * T.brave * (.35 + T.honor * .5), '不遜な物言い'); break;
      case 'observe': if (isBy) add((G.nov - 1) * .75, '見飽きた'); add(.12 + E.curiosity * .55 * (.5 + T.curious), '好奇心'); if (G.unknown || G.act === 'gesture') add(.18, '意図が読めない'); if (F.odd && isBy) add(.12, '奇妙な行動'); if (F.distract && isBy) add(F.distract * (.95 - T.cunning * .45 + T.greed * .2 + T.curious * .15) * (A.canSpeak ? 1 : .8), '気を取られた'); if ((F.loss || F.awe) && isBy) add(.28 * lang, '言葉の真偽を測っている'); add(-D * .25 - anger * .4 - fear * .1); if (p.relation === 'foe' && Q.inCombat && !F.odd) add(-.25); if (['ally_died', 'betrayed', 'provoked', 'hp_critical', 'hp_half'].includes(G.type)) add(-.3); if (F.ask || G.command) add(-.1); break;
      case 'lead': add(.12 + T.kind * .2 + trust * .5 + debt * .3, '案内してもよい'); add(.25 * lang, '道を尋ねられた'); add((F.offer ?? 0) * T.greed * .3, '報酬'); if (p.relation === 'foe') add(-.35 + T.cunning * .1, '敵に教える義理はない'); add(-anger * .6); if (o.work) add(T.brave * .15); if (A.merchant) add(-.2); break;
      case 'talk': add(.2 + T.kind * .1); if (isBy && (F.ask || F.greet || F.praise || F.thanks || F.apology)) add(.28, '話しかけられた'); if (G.type === 'addressed' && p.relation !== 'foe') add(.18); if (p.relation === 'foe') add(-.35); if (isBy && ['why', 'hungry', 'regret', 'sell', 'secret', 'joke', 'friend'].includes(G.topic) && !(G.topic === 'friend' && p.relation === 'foe')) add(.34 * G.nov, '言葉が引っかかった'); if (F.threat || F.demand) add(-.2); add(-anger * .4); if (isBy && (F.ally || F.truce || F.submit || G.command)) add(-.2); break;
      case 'trade': add(.15); if (G.type === 'addressed') add(.15); if (/買|売|商|店|薬|見せ/.test(G.text ?? '')) add(.6, '商売の話'); add(-D); add(-anger); break;
      case 'take': add(.05 + T.greed * .3 + T.curious * .1, '目の前に獲物'); if (o.item === 'meat') add(A.canSpeak ? 0 : .3, '腹が減っている'); if (Q.hungry) add(.15); add(-D * .25 - E.anger * .3); if (A.kind === 'npc') add(-.3); if (/slime|sporecap|rockgolem|wraith/.test(A.species ?? '') && o.item !== 'meat') add(-.4); break;
      case 'leave': add(-.02 + D * .1 + T.kind * .08); if (G.command === 'leave' && isBy) add(.3 + fear * .3 - T.brave * .1, '去れと言われた'); if (['spared', 'paid'].includes(G.type)) add(.3, '見逃された'); if (p.relation === 'foe' && Q.inCombat) add(-.15); add(-anger * .4); if (p.stance === 'ally') add(-.4); break;
      case 'wait': add(.1 + trust * .5 + (G.command === 'wait' ? .35 : 0) + (G.type === 'they_yield' ? T.kind * .1 : 0), '待てと言われた'); if (p.relation === 'foe') add(-.3); add(-anger * .4); break;
      case 'betray': add(-.55 + T.cunning * .5 + T.greed * .45 - T.loyal * .5 - T.honor * .5 - T.kind * .4, '出し抜く好機'); add((1 - p.hp) * .35, '相手が弱っている'); add(Math.min(.2, p.gold / 1200), '大金'); add(-trust * .9 - debt * .8, '信頼・恩'); if (p.relation === 'foe') add(-.8); if (A.kind !== 'npc') add(-.5); break;
    }
    if (cur && cur.type === o.type && cur.target === o.target && cur.age < 12) add(.08);
    u += (((Math.sin((S.rand * 997 + out.length * 13.7) * 78.23) * 43758.5) % 1 + 1) % 1 - .5) * .09; // 個体差のゆらぎ（小さく、性格を覆さない）
    out.push({ o, u, why: why.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])) });
  }
  return out.sort((a, b) => b.u - a.u);
}

const REFUSABLE = { ally: 1, lead: 1, truce: 1, heal: 1 };
/** 記憶から前置きを作る。行動と過去の出来事が食い違わないよう、同じ記憶を根拠にする */
function prefix(S, act) {
  if (!S.actor.canSpeak || S.rand < .35) return '';
  const m = S.memories.find((x) => x.actor === S.trigger.by && x.ago < 400 && x.ago > 3 && Math.abs(x.val) >= .4 && !['addressed', 'gesture'].includes(x.type));
  if (!m) return '';
  const good = m.val > 0, friendly = ['ally', 'truce', 'lead', 'give', 'heal', 'talk', 'protect', 'wait', 'leave'].includes(act);
  if (good !== friendly) return '';
  return { ally_died: '仲間を殺したお前が……。', spared: '見逃してくれた借りがある。', rescued: 'さっきは命を救われた。', healed: '傷を癒してくれたな。', gift: 'さっきの品、忘れてない。', betrayed: '一度裏切ったくせに。', cruelty: '無抵抗の者を襲うのを見たぞ。', kin_helped: '仲間を助けてくれたな。', provoked: '先に手を出したのはそっちだ。' }[m.type] ?? '';
}
const KNOW = {
  brother: { sia: '兄は……この迷宮で消息を絶ったんです。何か見つけたら教えてください', '*': 'さあ、知らないな' },
  soul: { '*': '同じ魔物を倒し続けると、ごく稀に魂が残るそうだ。持てる数は自分のレベルまで' },
  gold: { '*': '魔物や宝箱から手に入る。閉鎖前に使い切るのも手だ' },
};
// 日常の話題：[話題, 街の人・冒険者, 魔物]。知らないことは知らないと答え、無関係な攻略情報でごまかさない。
const SMALL = [
  [/料理|食べ|飯|腹|うまい|美味|酒/, { mira: '今日は豆と燻製肉の煮込みだよ。迷宮帰りの連中はこれを三杯食うのさ', toto: '干し肉ならありますよ。獣にも人気です', '*': 'ミラの宿の煮込みは悪くない' }, '腹なら、いつも減ってる'],
  [/天気|晴れ|雨|空|暑|寒/, { '*': '迷宮の空は、外の空とは別物だ。当てにするな' }, '空のことは、空に聞け'],
  [/家族|子供|結婚|恋|好き(な|だ)|友/, { sia: '兄がいます。迷宮で行方がわからなくなって…', bold: '家族か。生きて帰る理由だ', '*': 'そういう話は、生きて戻ってからにしよう' }, '群れの仲間がいる。それで十分だ'],
  [/金|稼|儲|安く|値段/, { kai: '金の話なら聞くぜ。ただし先払いだ', pia: '値引き？　何度も来てくれるなら考えるよ', '*': '楽な儲け話には、たいてい牙がついてる' }, '光るものは、好きだ'],
  [/強く|鍛え|武器|装備/, { goln: '武器は嘘をつかん。鍛えただけ応える', '*': '同じ相手を倒し続けても腕は上がらん。だが魂は落ちることがある' }, '強い者が残る。それだけだ'],
  [/眠|寝|疲れ|休/, { mira: '部屋なら空いてるよ。ゆっくりお休み', '*': '焚き火のそばなら傷の治りも早い' }, '眠っている間に狩られるなよ'],
  [/生き|死|怖|神|意味/, { '*': '怖くない奴から死んでいく。怖いくらいがちょうどいい' }, '死ぬのは、嫌だ'],
];
function answer(S) {
  const { trigger: G, actor: A } = S, m = G.mention;
  if (G.command === 'lead' && S.people.find((p) => p.id === G.by)?.relation === 'foe') return A.kind === 'npc' ? 'あんたに教える気はない' : '敵に道を教える義理はない';
  if (m?.kind === 'topic') return KNOW[m.id][A.id] ?? KNOW[m.id]['*'];
  if (m?.kind === 'species') { const s = SPECIES[m.id]; return s.id === A.species ? '俺たちのことを聞いてどうする？' : `${s.name}は等級${s.grade}${s.boss ? 'の主だ。ポータルを守ってる' : 'だ'}。${s.stance === 'aggro' ? '見つかれば襲ってくる' : s.stance === 'timid' ? '臆病ですぐ逃げる' : '手を出さなければ大人しい'}`; }
  if (/名前|誰/.test(G.text ?? '')) return `${A.name}${A.job ? '、' + A.job + 'だ' : ''}`;
  if (/目的|なぜ|どうして|何して/.test(G.text ?? '') && A.goal) return `${A.goal}……それが今やるべきことだ`;
  if (G.feats?.apology) return S.memories.some((m) => m.actor === G.by && m.val <= -.4) ? '謝って済むことじゃない。だが、聞くだけは聞いた' : '何を謝ってる？　心当たりがない';
  if (G.feats?.praise) return 'そう言われると悪い気はしないな';
  if (G.feats?.insult) return '……聞かなかったことにしてやる';
  if (G.feats?.thanks) return '気にするな';
  if (G.feats?.greet) return A.kind === 'npc' ? `${A.name}だ。無理はするなよ` : '……挨拶とは珍しい奴だ';
  if (G.unknown && G.text) return `「${G.text.slice(0, 12)}${G.text.length > 12 ? '…' : ''}」……？　どういう意味だ`;
  if (S.state.danger > .5) return '話は後だ、敵がいる！';
  const sm = SMALL.find(([re]) => re.test(G.text ?? '')); if (sm) return A.kind === 'npc' ? sm[1][A.id] ?? sm[1]['*'] : sm[2];
  if (G.feats?.ask) return A.kind === 'npc' ? '悪いが、それは知らない' : 'そんなこと、考えたこともない';
  return ['封印碑を全部起こせばポータルが開く', '宿も街も、閉鎖されるまで戻れないからな', '獣は言葉より態度を見てる。武器を収めて肉を差し出してみな'][Math.floor(S.rand * 3) % 3];
}

export function decide(S) {
  const ranked = scoreOptions(S);
  if (!ranked.length) return { action: { type: 'none' }, say: '', reason: '取れる行動がない' };
  let { o, u, why } = ranked[0];
  const A = S.actor, G = S.trigger, Q = S.state;
  if (u < .12) return { action: { type: 'none' }, say: '', reason: '気に留めるほどのことではない' };
  const name = (id) => S.people.find((p) => p.id === id)?.name;
  const slots = { prefix: prefix(S, o.type), foe: o.against ? SPECIES[o.against]?.name : S.people.find((p) => p.relation === 'foe' && p.id !== o.target)?.name, gold: o.gold, poi: o.poiName, topic: '', who: A.kind === 'monster' ? '人間' : 'あんた' };
  let key = o.type; const target0 = o.target;
  // 頼まれたのに断る場合は、断りの言葉にする
  const asked = G.feats?.ally ? 'ally' : G.feats?.truce || G.feats?.submit ? 'truce' : G.command === 'lead' ? 'lead' : G.command === 'heal' ? 'heal' : null;
  if (['gift', 'healed', 'rescued', 'spared'].includes(G.type) && ['truce', 'observe', 'talk', 'leave'].includes(o.type)) key = 'thanks';
  else if (asked && REFUSABLE[asked] && ['attack', 'threaten', 'talk', 'observe', 'leave', 'demand'].includes(o.type) && !(asked === 'lead' && o.type === 'talk') && o.type !== 'demand' && !(o.type === 'attack' && target0 !== G.by)) key = 'refuse';
  else if (o.type === 'attack' && target0 !== G.by && G.type === 'addressed' && A.kind === 'npc') key = 'protect';
  else if (o.type === 'talk') { key = 'answer'; slots.topic = answer(S); }
  // 話題や動作に固有の返しがあれば、行動と矛盾しない範囲で優先する
  const own = target0 === G.by && ['addressed', 'gesture'].includes(G.type) && (['observe', 'talk', 'threaten', 'leave'].includes(o.type) && G.act !== 'menace' && !(key === 'refuse' && !G.topic && !G.act) || o.type === 'truce' && ['divine', 'friend', 'loss', 'pet', 'perform', 'cry'].includes(G.topic ?? G.act) || o.type === 'attack' && ['rude', 'loss', 'fire'].includes(G.topic ?? G.act) || o.type === 'flee' && ['divine', 'loss', 'fire'].includes(G.topic ?? G.act)) ? reply(A, G, { bossDown: Q.bossDown, trust: S.people.find((p) => p.id === G.by)?.trust ?? 0 }, S.rand) : null;
  if (own && key === 'refuse') key = 'own';
  const say = o.type === 'none' ? '' : own ?? compose(A, key, slots, S.rand);
  const { type, target, ...params } = o;
  const res = { action: { type, target, ...params }, say, reason: why.filter(([v]) => v > 0).slice(0, 3).map(([, r]) => r).filter((r, i, a) => a.indexOf(r) === i).join('・') || 'なんとなく' };
  if (key === 'refuse') { // 断るときは、頼みを断った理由そのものを残す
    const neg = ranked.find((x) => x.o.type === asked)?.why.filter(([v]) => v < 0).slice(0, 2).map(([, r]) => r);
    res.reason = neg?.length ? neg.join('・') : 'まだ信頼が足りない';
  }
  // 2手目：呼んでから退く、渡してから離れる等
  if (type === 'call') { const n = ranked.find((x) => ['attack', 'flee', 'hide', 'surrender'].includes(x.o.type)); if (n) res.then = [{ type: n.o.type, target: n.o.target }]; }
  if (type === 'give' && params.gold) res.then = [{ type: 'flee', target }];
  if (type === 'ally' && name(target)) res.reason += `（${name(target)}と共闘）`;
  return res;
}
