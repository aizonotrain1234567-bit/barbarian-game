// 自由文 → 意図の特徴量（オフライン用の解釈器）と、行動に合わせた台詞の合成。
// 外部AI接続時は原文もそのまま渡すため、ここは「APIなしでも破綻しない」ための層。
import { SPECIES } from '../data/species.js';
import { clamp } from '../core/rng.js';
import { topicOf } from './topics.js';

const LEX = {
  threat: /殺(す|して?や|され|るぞ)|ぶっ(殺|飛ば|つぶ|潰)|倒す(ぞ|から)|覚悟|命は?ない|ただじゃ|痛い目|斬(る|って)|八つ裂き|皆殺し|後悔させ|脅|剣を(突き|向け)|睨|威嚇|雄叫び|吠え|\b(kill|die|destroy)\b/i,
  submit: /許して|見逃|命だけ|殺さないで|勘弁|降参|降伏|参った|まいった|土下座|負けを認|ひざまず|跪|平伏|\b(surrender|mercy|spare)\b/i,
  truce: /(戦|争)[うい](つもり|気)|争いたく|戦いたくな|敵(じゃ|では)?な|休戦|停戦|和解|仲直り|やめよう|武器を(収|納|捨|下ろ|下げ|置)|剣を(収|納|捨|下ろ|下げ|置|鞘)|落ち着|話(し合|を聞|そう|がある)|平和|丸腰|両手を(上|挙)|怖くない|大丈夫だ|\b(peace|truce|calm|friend)\b/i,
  offer: /やる(から|よ)|あげ(る|よう|ます)|渡す|差し出|差し上げ|金なら|どうぞ|分けて(やる|あげ)|取引|報酬|山分け|礼は(する|弾)|\b(give|offer|deal)\b/i,
  ally: /一緒に|手を組|仲間に|協力|共闘|力を貸|味方に|加勢|組まない|組もう|ついて(来|き|こ)|付いて(来|き)|雇(う|い)|来てくれ|同盟|\b(join|together|follow me|help me fight)\b/i,
  insult: /バカ|馬鹿|弱虫|雑魚|ざこ|臆病|醜|腰抜け|間抜け|くず|クズ|アホ|臭い|のろま|笑わせ|\b(stupid|coward|weak)\b/i,
  praise: /強いな|すごい|見事|立派|かっこ|素晴|さすが|美し|かわい|可愛|偉大|\b(great|awesome|beautiful)\b/i,
  apology: /ごめん|すまな|すまん|申し訳|悪かった|謝(る|り|罪)|\bsorry\b/i,
  thanks: /ありがと|感謝|恩に着|助かった|\bthank/i,
  greet: /こんにち|おはよ|こんばん|やあ|よう[、！!。]|はじめまして|元気\?|元気？|手を振|お辞儀|\b(hello|hi)\b/i,
  ask: /[?？]|どこ|教え|知って|聞きたい|なぜ|どうして|何(が|を|者|か)|\b(where|what|why|who)\b/i,
  warn: /危ない|後ろ(だ|に|を)|(来る|来た|来てる|迫って)|大群|気をつけ|罠|崩れ|\b(danger|behind you|watch out)\b/i,
  demand: /よこせ|寄越せ|出せ|置いて(い)?け|金をくれ|金を払|身ぐるみ|\b(hand over|give me)\b/i,
  lie: /嘘|騙|実は(俺|私|僕).*(神|王|魔王|竜|仲間|同族)|(俺|私|僕|おれ|わたし).{0,4}(神|魔王|王様|竜|ゴブリン|同族|同胞)(だ|です)/,
};
const COMMANDS = [
  ['leave', /帰れ|去れ|立ち去|あっち(へ|に)?行|出て(い)?け|消えろ|どいて|どけ|\bgo away\b/i],
  ['flee', /逃げ(ろ|て|よう|なさい)|退(け|こう)|下がれ|下がって|離れ(ろ|て)|\brun\b/i],
  ['wait', /待(て|って)|止まれ|止まって|動くな|ここにいて|そこにいて|\b(stop|wait|stay)\b/i],
  ['protect', /守って|守れ|援護|庇って|かばって|\bprotect\b/i],
  ['heal', /回復|治(して|療|せ)|手当|癒|\bheal\b/i],
  ['portal', /(ポータル).*(開|起動)|\bopen the portal\b/i],
  ['seal', /(封印|石碑|碑).*(起動|解|開|触)/],
  ['lead', /案内|連れて(って|行って|いって)|導いて|道を|どこ|場所|\b(guide|lead|where)\b/i],
  ['attack', /攻撃(しろ|して|せよ|だ)|倒(せ|して|そう|すのを|しに)|やっつけ|かかれ|襲(え|って)|殺(れ|して(くれ|こい|きて))|討(て|とう|伐)|戦(え|って)|\b(attack|fight)\b/i],
  ['follow', /ついて(来|き|こ)|付いて(来|き)|来て(くれ|$)|一緒に(来|行)|\b(follow|come)\b/i],
  ['hide', /隠れ|\bhide\b/i],
  ['sing', /歌(って|え)|踊(って|れ)/],
];
const ACTS = [
  ['playdead', /死んだふり|倒れ(たふり|込)|動かなくな/, { odd: .8, submit: .25 }],
  ['perform', /踊|歌|口笛|楽器|演奏|逆立ち|変な(顔|動|ポーズ|踊)|ポーズ|芸|モノマネ|物真似|くるくる|跳ね回/, { odd: .8, calm: .35 }],
  ['bow', /土下座|ひざまず|跪|平伏|頭を下げ|お辞儀/, { submit: .7, odd: .2 }],
  ['disarm', /(武器|剣|斧)を(捨|収|納|下ろ|置|鞘)|丸腰|両手を(上|挙)/, { truce: .8 }],
  ['rest', /寝(る|転|そべ|た)|眠|座(る|り|って)|昼寝/, { odd: .6, calm: .3 }],
  ['cry', /泣|涙/, { odd: .4, calm: .4, submit: .2 }],
  ['laugh', /笑|にやり|ニヤ/, { odd: .45 }],
  ['pray', /祈|拝/, { odd: .5, calm: .2 }],
  ['pet', /撫で|なで|触(る|れ)|抱(き|く)|頭を撫/, { odd: .6, calm: .4, help: .15 }],
  ['menace', /剣を(突き|向け)|睨|威嚇|雄叫び|吠え|叫|地面を(叩|殴|蹴)|石を(投げ|ぶつけ)|投げつけ|唾/, { threat: .7 }],
  ['fire', /火を(つけ|放)|燃や|放火|松明/, { threat: .4, odd: .2 }],
  ['dig', /掘/, { odd: .6, calm: .25 }],
  ['love', /ウインク|投げキ|ハグ|手を握/, { odd: .5, calm: .3 }],
  ['imitate', /真似|鳴き(声|まね)|四つん這い|同じ動き/, { odd: .9, calm: .25 }],
];
const NEG = /(殺|攻撃|倒|斬|傷つけ|戦|襲)[^。！!、]{0,4}(さない|しない|わない|らない|けない|せない|いません|しません|さん(から|よ)|ないで|ない(から|よ|ぞ)?|つもりはない|気はない)/;

/** 文章 → { feats, command, act, mention, unknown } */
export function interpret(text, { act = false, names = {} } = {}) {
  const raw = String(text ?? '').slice(0, 120);
  const m = raw.match(/[（(*＊]([^)）*＊]+)[)）*＊]/), isAct = act || !!m;
  const feats = {};
  const add = (k, v) => { feats[k] = clamp((feats[k] ?? 0) + v); };
  const neg = NEG.test(raw);
  for (const k in LEX) if (LEX[k].test(raw)) add(k, .75);
  const tp = topicOf(raw), topic = tp?.[0] ?? null; if (tp) for (const k in tp[2]) add(k, tp[2][k]);
  if (topic === 'loss' || topic === 'why' || topic === 'regret') delete feats.threat;
  if (neg) { delete feats.threat; if (!feats.submit) add('truce', .8); }
  if (feats.submit && /殺さないで/.test(raw)) delete feats.truce;
  let doing = null;
  if (isAct) for (const [id, re, f] of ACTS) if (re.test(raw)) { doing ??= id; for (const k in f) add(k, f[k]); }
  if (isAct && !doing) { doing = 'gesture'; add('odd', .7); }
  let command = null;
  if (!isAct && !(neg && !/ついて|一緒/.test(raw))) for (const [id, re] of COMMANDS) if (re.test(raw)) { command = id; break; }
  if (['loss', 'why', 'regret', 'divine'].includes(topic) || topic === 'distract' && !/どこ/.test(raw)) command = null;
  if (command === 'attack' && feats.threat && !feats.ally) command = null;
  if (command === 'flee') delete feats.threat;
  if (command === 'leave' && !feats.threat) add('threat', .3);
  let mention = null, len = 0;
  for (const [name, ref] of Object.entries(names)) if (name.length > len && raw.includes(name)) { mention = { name, ...ref }; len = name.length; }
  if (/(降伏|降参|武器を(捨て|置|下ろ))(し?ろ|せよ|しなさい|して(くれ|ほしい)?|するんだ|け)([！!。、]|$|さも|でないと)/.test(raw)) { command = 'yield'; delete feats.submit; delete feats.truce; add('threat', .5); }
  if (/助けて|手を貸/.test(raw)) { add('ally', .75); add('submit', .4); }
  const known = Object.keys(feats).some((k) => k !== 'ask') || command || mention || (feats.ask && raw.length < 40);
  if (!known) add('odd', .55);
  if (/[!！]{1,}/.test(raw)) add('loud', .5);
  return { text: raw, feats, command, act: doing, topic, mention, unknown: !known };
}
/** 言及解決用の名前表 */
export function nameTable(w) {
  const t = { ボス: { kind: 'boss' }, 王の: { kind: 'boss' }, 女王: { kind: 'boss' }, ポータル: { kind: 'poi', id: 'portal' }, 封印碑: { kind: 'seal' }, 封印: { kind: 'seal' }, 野営地: { kind: 'poi', id: 'camp' }, 焚き火: { kind: 'poi', id: 'camp' }, 宝: { kind: 'chest' }, 兄: { kind: 'topic', id: 'brother' }, 魂: { kind: 'topic', id: 'soul' }, 金: { kind: 'topic', id: 'gold' } };
  for (const s of Object.values(SPECIES)) if (s.floor === w.player.floor) { t[s.name] = { kind: 'species', id: s.id }; if (s.boss) t[s.name.replace(/^.*(ガズ|アラクネ|ヴァルガ)$/, '$1')] = { kind: 'species', id: s.id }; }
  t.狼 ??= { kind: 'species', id: 'graywolf' }; t.スライム ??= { kind: 'species', id: 'slime' }; t.ゴブリン ??= { kind: 'species', id: 'goblin' }; t.猪 ??= { kind: 'species', id: 'boar' }; t.ウサギ ??= { kind: 'species', id: 'hornrabbit' };
  t.蜘蛛 ??= { kind: 'species', id: 'webspider' }; t.トロル ??= { kind: 'species', id: 'troll' }; t.竜 ??= { kind: 'species', id: 'flamedragon' }; t.オーク ??= { kind: 'species', id: 'orcwarrior' };
  for (const n of w.npcs) t[n.name] = { kind: 'entity', id: n.id };
  for (const p of w.map.pois) t[p.name.replace(/（.*/, '')] = { kind: 'poi', id: p.id };
  return t;
}

// ───── 台詞合成 ─────
const REG = { goblin: 'gob', harpy: 'gob', king: 'lord', queen: 'lord', dragon: 'lord', kobold: 'war', lizard: 'war', orc: 'war', knight: 'war', troll: 'troll', ghost: 'ghost', fairy: 'fairy', rina: 'rina', kai: 'kai', bold: 'bold', sia: 'soft', toto: 'soft', mira: 'soft', elma: 'soft', pia: 'soft', goln: 'bold', guard: 'bold' };
const L = {
  attack: { gob: ['ギヒッ、やっちまえ！', '{who}、ここがお前の墓だ！'], lord: ['愚か者め、思い知れ！', '我が前に立つとは。'], war: ['参る！', '退かぬ。構えろ！'], troll: ['ツブス……！'], ghost: ['……還れ……'], fairy: ['もう怒ったからね！'], rina: ['いくよ、覚悟！', '逃がさない！'], kai: ['悪いな、恨みっこなしだ'], bold: ['ここは通さん！'], soft: ['こ、来ないでください！'] },
  flee: { gob: ['ヒィッ！　命あっての物種だ！', 'やってられるか！'], lord: ['ぐ……この屈辱、忘れぬぞ'], war: ['くっ、立て直す！'], troll: ['イタイ、イヤダ……！'], ghost: ['……消える……'], fairy: ['きゃーっ、逃げろー！'], rina: ['無理、いったん引く！'], kai: ['割に合わねえ、じゃあな！'], bold: ['下がれ、ここは分が悪い！'], soft: ['だ、だめです、逃げましょう！'] },
  surrender: { gob: ['ま、待て！　降参だ、武器は捨てた！', 'こ、殺さないでくれ！　金もやる！'], lord: ['……見事だ。我の負けを認めよう'], war: ['我らの負けだ。好きにしろ', '……斬るなら斬れ。もう戦わぬ'], troll: ['モウ、ヤメル……'], ghost: ['……もう、よい……'], fairy: ['ごめんなさい、もうしないから！'], rina: ['参った……あたしの負けだ'], kai: ['わかった、わかったって！　降参！'], bold: ['剣を置く。だから皆には手を出すな'], soft: ['お願いです、もうやめて……'] },
  help: { gob: ['おーい！　仲間ども、来てくれぇ！'], lord: ['者ども、集え！'], war: ['同胞よ、加勢を頼む！'], troll: ['ミンナ、クル！'], ghost: ['……集え……'], fairy: ['みんなー、助けてー！'], rina: ['誰か、手を貸して！'], kai: ['おい、見てないで手伝え！'], bold: ['総員、集まれ！'], soft: ['誰か、助けてください！'] },
  ally: { gob: ['ヒヒ、いいぜ。{foe}相手なら手を組んでやる', 'お前といた方が長生きできそうだ'], lord: ['よかろう。ひととき、力を貸してやる'], war: ['その剣に応えよう。共に戦う', '借りは戦で返す。背中は任せろ'], troll: ['オマエ、トモダチ。イッショ'], ghost: ['……ともに……ゆこう……'], fairy: ['わーい、冒険だね！　ついてくよ！'], rina: ['乗った！　一緒に行こう'], kai: ['分け前はもらうぜ。組んでやる'], bold: ['うむ、共に行こう。前は俺が受ける'], soft: ['わ、わかりました。ご一緒します'] },
  truce: { gob: ['チッ……今日は見逃してやる', 'わ、わかった。もう戦わねえ'], lord: ['……興が削がれた。去るがよい'], war: ['武器を収める者は斬らぬ。行け', '承知した。争いはここまでだ'], troll: ['ワカッタ。ケンカ、オワリ'], ghost: ['……よい……去れ……'], fairy: ['ほんと？　じゃあ仲直りね！'], rina: ['……わかった。剣は下ろすよ'], kai: ['ま、争っても儲からねえしな'], bold: ['分かってくれればいい'], soft: ['よかった……本当に、よかったです'] },
  refuse: { gob: ['ギャハハ、誰が信じるか！'], lord: ['笑止。その程度で我が心は動かぬ'], war: ['断る。言葉ではなく剣で語れ'], troll: ['イヤダ'], ghost: ['……否……'], fairy: ['やーだよー'], rina: ['悪いけど、それは聞けない'], kai: ['タダじゃ動かねえよ'], bold: ['すまんが、それはできん'], soft: ['ごめんなさい、それはできません'] },
  demand: { gob: ['助かりたきゃ有り金置いてけ！　{gold}Gだ！', 'ヒヒ、口より財布を開けな。{gold}Gで手を打ってやる', '{gold}Gよこしな。そしたら聞いてやるよ'], lord: ['命が惜しくば、{gold}Gを捧げよ'], war: ['通りたくば{gold}G置いていけ'], troll: ['ナニカ、クレ。{gold}G'], ghost: ['……供物を……{gold}G……'], fairy: ['{gold}Gくれたら許してあげる♪'], rina: ['迷惑料、{gold}G。払ってよね'], kai: ['見逃し料、{gold}Gってとこだな'], bold: ['償いに{gold}G払ってもらおう'], soft: ['あの、{gold}Gお願いします……'] },
  give: { gob: ['こ、これをやるから勘弁しろ！'], lord: ['受け取れ。これで手打ちだ'], war: ['これを受け取れ。借りは返す'], troll: ['コレ、ヤル'], ghost: ['……これを……'], fairy: ['これあげる！'], rina: ['ほら、これ使って'], kai: ['……今回だけだぞ'], bold: ['持っていけ、役に立つ'], soft: ['よかったら、これを使ってください'] },
  protect: { gob: ['こいつは俺の獲物……いや、仲間だ！'], lord: ['我が庇護の下にある者に触れるな'], war: ['下がれ、私が受ける！'], troll: ['マモル！'], ghost: ['……守る……'], fairy: ['いじめちゃだめー！'], rina: ['あたしの後ろに！'], kai: ['ちっ、世話が焼ける！'], bold: ['任せろ、俺が盾になる！'], soft: ['私が、守ります！'] },
  heal: { soft: ['動かないで。すぐ治します', '大丈夫、傷は浅いです'], rina: ['薬、使って！'], bold: ['ほら、飲め'], kai: ['貸しにしとくぜ'], war: ['手当てをする。じっとしていろ'], gob: ['ほらよ、死なれちゃ困る'], fairy: ['いたいのいたいの、とんでけー'], lord: ['癒してやろう'] },
  observe: { gob: ['……なんだぁ？　何してんだお前'], lord: ['ほう……妙な真似をする'], war: ['……何のつもりだ'], troll: ['……？　ヘンナ、ヤツ'], ghost: ['……？……'], fairy: ['なにそれなにそれ、おもしろーい！'], rina: ['ぷっ、何それ。変なの'], kai: ['……頭でも打ったか？'], bold: ['む……どうした、大丈夫か？'], soft: ['えっと……どうされたんですか？'] },
  threaten: { gob: ['それ以上近づくと噛みつくぞ！'], lord: ['頭が高いぞ、{who}'], war: ['止まれ。ここは我らの地だ'], troll: ['コッチ、クルナ'], ghost: ['……立ち去れ……'], fairy: ['こっち来ないでってば！'], rina: ['それ以上やるなら、相手になるよ'], kai: ['おっと、そこまでだ。財布に触るなよ'], bold: ['よせ。次は容赦せんぞ'], soft: ['や、やめてください。人を呼びますよ'] },
  lead: { gob: ['{poi}？　ヒヒ、こっちだ、ついてきな'], lord: ['{poi}ならば、あちらだ'], war: ['{poi}だな。案内しよう'], troll: ['{poi}、アッチ。ツイテコイ'], ghost: ['……{poi}……こちら……'], fairy: ['{poi}ならこっちこっち！'], rina: ['{poi}ならこっち。置いてくよ！'], kai: ['{poi}ね。貸しイチだからな'], bold: ['{poi}まで送ろう。離れるな'], soft: ['{poi}ですね。こちらです'] },
  leave: { gob: ['へっ、もう関わらねえよ'], lord: ['下がってよい'], war: ['……では、行く'], troll: ['カエル'], ghost: ['……さらば……'], fairy: ['ばいばーい！'], rina: ['じゃ、先行くね'], kai: ['んじゃ、俺はこれで'], bold: ['では、気をつけてな'], soft: ['それでは、失礼しますね'] },
  hide: { gob: ['し、静かに……隠れるんだ'], kai: ['身を隠すぜ'], fairy: ['かくれんぼだよ！'], soft: ['か、隠れましょう……'] },
  pursue: { gob: ['逃がすかよぉ！'], lord: ['逃げ切れると思うな'], war: ['背を見せるか、待て！'], rina: ['待ちなさい！'], bold: ['逃がさん！'], troll: ['マテ！'], ghost: ['……逃さぬ……'], fairy: ['まてまてー！'], kai: ['おい、逃げんなよ！'] },
  take: { gob: ['おっ、いいもんあるじゃねえか！'], troll: ['ニク！'], fairy: ['もーらった！'], harpy: ['いただき！'], kai: ['お、落とし物だ'] },
  wait: { rina: ['わかった、ここにいる'], bold: ['うむ、待とう'], soft: ['はい、ここで待っています'], kai: ['へいへい、待ってますよ'], gob: ['お、おう。動かねえよ'], war: ['承知'], fairy: ['まってるー！'], troll: ['マツ'], lord: ['ふん、よかろう'] },
  thanks: { gob: ['た、助かった……恩に着るぜ'], lord: ['礼を言おう、小さき者よ'], war: ['恩は忘れぬ'], troll: ['アリガト'], ghost: ['……あたたかい……'], fairy: ['ありがと、だいすき！'], rina: ['ありがと、助かった！'], kai: ['……借りができちまったな'], bold: ['かたじけない。この恩は必ず'], soft: ['ありがとうございます……本当に'] },
  betray: { kai: ['悪いな。財布は預かっとくぜ'], gob: ['ヒャハ、油断したな！'], lord: ['利用価値は終わりだ'], fairy: ['ひっかかったー！'] },
  answer: { gob: ['ああ？　{topic}'], lord: ['{topic}'], war: ['{topic}'], troll: ['ウー……{topic}'], ghost: ['……{topic}……'], fairy: ['えへへ、{topic}'], rina: ['{topic}'], kai: ['ふん、{topic}'], bold: ['ふむ。{topic}'], soft: ['えっと、{topic}'], mira: ['{topic}'], elma: ['{topic}'], pia: ['{topic}'], goln: ['{topic}'], guard: ['{topic}'] },
};
const GROWL = { attack: 'グルル……ガウッ！', flee: 'キャイン！', surrender: 'クゥーン……（腹を見せて伏せた）', help: 'アオォーン！', ally: 'クンクン……（隣に寄り添った）', truce: '（牙を収めた）', refuse: 'グルルル！', observe: '……？（首をかしげた）', threaten: 'グルルル……', take: 'ガツガツ……', thanks: '（鼻先をすり寄せた）', leave: '（静かに去っていった）', pursue: 'ガルルッ！', protect: 'ガウッ！（前に立ちはだかった）', wait: '（その場に座った）', hide: '（草むらに伏せた）', lead: '（こちらを振り返りながら歩き出した）', demand: '（前足で荷物を叩いた）' };
const MUTE = { surrender: '（小さく縮こまった）', ally: '（ぴたりと寄り添ってきた）', observe: '（じっとこちらを見ている）', truce: '（敵意が消えた）', take: '（夢中で食べている）', thanks: '（嬉しそうに揺れた）', wait: '（動きを止めた）', flee: '（慌てて逃げ出した）', threaten: '（体を膨らませて威嚇した）' };

/** 行動 → 台詞。会話だけで完結しないよう、必ず選ばれた行動を先に渡す。 */
export function compose(actor, type, slots = {}, pick = 0) {
  if (!actor.canSpeak) return (actor.beast ? GROWL : MUTE)[type] ?? '';
  const reg = REG[actor.style] ?? 'war', set = L[type]; if (!set) return '';
  const list = set[actor.style] ?? set[reg]; if (!list) return '';
  const s = list[Math.floor(pick * list.length) % list.length];
  return (slots.prefix ?? '') + s.replace(/\{(\w+)\}/g, (_, k) => slots[k] ?? { who: 'お前', foe: '奴', poi: 'その場所' }[k] ?? '');
}
