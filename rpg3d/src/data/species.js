// モンスター種の定義。1種 = 図鑑1枠 = 初回撃破EXP1回分 = 魂1種。
// traits: 勇気 brave / 攻撃性 aggr / 優しさ kind / 強欲 greed / 忠誠 loyal / 好奇心 curious / 名誉 honor / 狡猾 cunning
// intellect: 0=獣（言葉は通じないが態度は読む） 1=片言 2=会話可
const T = (brave, aggr, kind, greed, loyal, curious, honor, cunning) => ({ brave, aggr, kind, greed, loyal, curious, honor, cunning });

export const SPECIES = {
  // ───────── 第一階層 ─────────
  slime: {
    name: 'スライム', floor: 1, grade: 1, tribe: 'ooze', intellect: 0, stance: 'neutral', shape: 'blob', color: 0x6fd08c, size: 0.7,
    hp: 62, atk: 8, def: 0, spd: 2.6, traits: T(.5, .2, .4, .3, .2, .8, .1, .1), food: true, gold: [2, 5],
    moves: [{ kind: 'leap', range: 4, radius: 1.5, mult: 1, windup: .55, cd: 2.2 }],
    soul: { name: '粘体の魂', tags: ['粘', '再生'], stats: { hp: 25, def: 2 }, skill: { id: 'regen', name: '粘体再生', desc: '6秒かけてHPを30%回復', cd: 22, fx: { kind: 'heal', pct: .3, hot: 6 } } },
  },
  hornrabbit: {
    name: '角ウサギ', floor: 1, grade: 1, tribe: 'beast_small', intellect: 0, stance: 'timid', shape: 'quad', color: 0xe8dcc8, size: 0.55, horn: true,
    hp: 48, atk: 9, def: 0, spd: 5.6, traits: T(.25, .25, .4, .2, .3, .7, .1, .3), food: true, gold: [1, 4],
    moves: [{ kind: 'charge', dist: 6, speed: 13, mult: 1.2, windup: .5, cd: 2.6 }],
    soul: { name: '跳兎の魂', tags: ['獣', '疾'], stats: { spd: .5, crit: .03 }, skill: { id: 'hop', name: '跳兎脚', desc: '前方へ跳び、着地点の敵を攻撃', cd: 7, fx: { kind: 'leap', range: 8, radius: 2.4, mult: 1.5 } } },
  },
  fangrat: {
    name: '牙ネズミ', floor: 1, grade: 1, tribe: 'rat', intellect: 0, stance: 'aggro', shape: 'quad', color: 0x8a7a70, size: 0.45, pack: true,
    hp: 40, atk: 7, def: 0, spd: 5.0, traits: T(.35, .7, .1, .8, .5, .4, 0, .5), food: true, gold: [1, 4],
    moves: [{ kind: 'melee', range: 1.7, arc: 1.4, mult: 1, windup: .35, cd: 1.3 }],
    soul: { name: '群鼠の魂', tags: ['獣', '群'], stats: { atk: 2, spd: .2 }, skill: { id: 'flurry', name: '乱れ牙', desc: '前方を3連続で切り裂く', cd: 6, fx: { kind: 'cone', range: 3.4, arc: 1.7, mult: .75, hits: 3, gap: .12 } } },
  },
  goblin: {
    name: 'ゴブリン', floor: 1, grade: 2, tribe: 'goblin', intellect: 2, stance: 'aggro', shape: 'biped', color: 0x7fae4a, size: 0.85, weapon: 'club', pack: true, style: 'goblin',
    hp: 95, atk: 12, def: 2, spd: 4.3, traits: T(.3, .65, .15, .85, .45, .5, .1, .7), gold: [6, 14],
    moves: [{ kind: 'melee', range: 2.0, arc: 1.6, mult: 1, windup: .45, cd: 1.6 }],
    soul: { name: '小鬼の魂', tags: ['鬼', '狡'], stats: { atk: 3, gold: .15 }, skill: { id: 'daggers', name: '投げ刃', desc: '3本の刃を扇状に投げる', cd: 5, fx: { kind: 'proj', count: 3, spread: .35, speed: 20, range: 15, mult: .8 } } },
  },
  kobold: {
    name: 'コボルト槍兵', floor: 1, grade: 2, tribe: 'kobold', intellect: 2, stance: 'neutral', shape: 'biped', color: 0xb08050, size: 0.95, weapon: 'spear', pack: true, style: 'kobold',
    hp: 110, atk: 13, def: 3, spd: 4.0, traits: T(.6, .4, .45, .3, .9, .5, .7, .3), gold: [4, 10],
    moves: [{ kind: 'melee', range: 3.0, arc: .7, mult: 1.1, windup: .55, cd: 1.9 }],
    soul: { name: '槍犬の魂', tags: ['獣', '武'], stats: { atk: 2, def: 3 }, skill: { id: 'pierce', name: '貫き槍', desc: '一直線を貫く槍気を放つ', cd: 6, fx: { kind: 'proj', count: 1, spread: 0, speed: 26, range: 18, mult: 1.7, pierce: true, r: .9 } } },
  },
  graywolf: {
    name: '灰狼', floor: 1, grade: 2, tribe: 'wolf', intellect: 1, beast: true, stance: 'aggro', shape: 'quad', color: 0x8d99a6, size: 0.95, pack: true,
    hp: 105, atk: 13, def: 1, spd: 6.0, traits: T(.6, .65, .35, .2, .95, .4, .4, .5), eats: ['hornrabbit', 'fangrat'], food: true, gold: [2, 8],
    moves: [{ kind: 'charge', dist: 5, speed: 14, mult: 1.1, windup: .45, cd: 2.4 }, { kind: 'melee', range: 1.9, arc: 1.3, mult: .9, windup: .3, cd: 1.4 }],
    soul: { name: '群狼の魂', tags: ['獣', '群'], stats: { atk: 3, spd: .3 }, skill: { id: 'howl', name: '群狼の咆哮', desc: '8秒間、自分と近くの仲間の攻撃+35%・速度+15%', cd: 20, fx: { kind: 'buff', stats: { atk: 1.35, spd: 1.15 }, dur: 8, radius: 14 } } },
  },
  boar: {
    name: '大猪', floor: 1, grade: 3, tribe: 'boar', intellect: 0, stance: 'neutral', shape: 'quad', color: 0x6b4a35, size: 1.35, tusk: true,
    hp: 230, atk: 19, def: 5, spd: 4.4, traits: T(.85, .75, .1, .5, .2, .2, .2, .1), food: true, gold: [6, 14],
    moves: [{ kind: 'charge', dist: 12, speed: 15, mult: 1.5, windup: .85, cd: 4, kb: 6 }, { kind: 'melee', range: 2.3, arc: 1.5, mult: .9, windup: .5, cd: 1.8 }],
    soul: { name: '猪突の魂', tags: ['獣', '剛'], stats: { hp: 40, atk: 3 }, skill: { id: 'rush', name: '猪突猛進', desc: '長距離を突進し、触れた敵を吹き飛ばす', cd: 9, fx: { kind: 'charge', dist: 13, speed: 24, mult: 2.0, kb: 7 } } },
  },
  goblinking: {
    name: 'ゴブリン王ガズ', floor: 1, grade: 3, boss: true, tribe: 'goblin', intellect: 2, stance: 'aggro', shape: 'biped', color: 0x5d8f35, size: 1.9, weapon: 'axe', crown: true, style: 'king',
    hp: 1000, atk: 21, def: 6, spd: 3.9, traits: T(.6, .75, .1, .95, .3, .5, .25, .85), gold: [90, 130],
    moves: [
      { kind: 'melee', range: 3.4, arc: 2.0, mult: 1.1, windup: .65, cd: 1.9, kb: 3 },
      { kind: 'leap', range: 10, radius: 3.4, mult: 1.6, windup: .9, cd: 7 },
      { kind: 'summon', species: 'goblin', n: 2, windup: 1.2, cd: 24, below: .7 },
    ],
    soul: { name: '小鬼王の魂', tags: ['鬼', '王'], stats: { hp: 40, atk: 5 }, skill: { id: 'command', name: '王の号令', desc: '小鬼の霊を2体、18秒間呼び出す', cd: 30, fx: { kind: 'summon', species: 'goblin', n: 2, dur: 18 } } },
  },

  // ───────── 第二階層 ─────────
  marshfrog: {
    name: '沼大蛙', floor: 2, grade: 2, tribe: 'frog', intellect: 0, stance: 'neutral', shape: 'frog', color: 0x5f9e6e, size: 0.95,
    hp: 150, atk: 15, def: 2, spd: 3.6, traits: T(.4, .4, .2, .7, .1, .6, .1, .2), food: true, gold: [5, 11],
    moves: [{ kind: 'pull', range: 9, mult: .5, windup: .6, cd: 5 }, { kind: 'melee', range: 2.0, arc: 1.4, mult: 1, windup: .4, cd: 1.5 }],
    soul: { name: '長舌の魂', tags: ['粘', '狡'], stats: { hp: 25, spd: .3 }, skill: { id: 'tongue', name: '引き寄せ', desc: '前方の敵を手元へ引き寄せ、足を鈍らせる', cd: 8, fx: { kind: 'pull', range: 12, arc: 1.1, mult: .9, status: { type: 'slow', dur: 2.5, power: .5 } } } },
  },
  sporecap: {
    name: '胞子茸', floor: 2, grade: 3, tribe: 'fungus', intellect: 0, stance: 'neutral', shape: 'mushroom', color: 0xa45fc0, size: 1.0,
    hp: 190, atk: 15, def: 3, spd: 1.8, traits: T(.7, .2, .5, .1, .5, .3, .1, .1), gold: [5, 12],
    moves: [{ kind: 'zone', radius: 3.2, dur: 5, mult: .35, windup: .7, cd: 6, at: 'self', range: 4.2, status: { type: 'poison', dur: 4, power: .22 } }],
    soul: { name: '毒茸の魂', tags: ['毒', '再生'], stats: { hp: 30, def: 2 }, skill: { id: 'spore', name: '毒胞子', desc: '6秒残る毒霧を足元に撒く', cd: 12, fx: { kind: 'zone', radius: 4.2, dur: 6, mult: .4, at: 'self', status: { type: 'poison', dur: 4, power: .35 } } } },
  },
  webspider: {
    name: '霧大蜘蛛', floor: 2, grade: 3, tribe: 'spider', intellect: 1, beast: true, stance: 'aggro', shape: 'spider', color: 0x4a4560, size: 1.05,
    hp: 180, atk: 18, def: 3, spd: 4.6, traits: T(.5, .75, .05, .6, .3, .3, .1, .8), eats: ['marshfrog'], gold: [6, 13],
    moves: [{ kind: 'proj', count: 1, spread: 0, speed: 13, range: 11, min: 4, mult: .5, windup: .6, cd: 4.5, status: { type: 'slow', dur: 2.5, power: .5 } }, { kind: 'melee', range: 2.1, arc: 1.3, mult: 1.1, windup: .4, cd: 1.5, status: { type: 'poison', dur: 3, power: .15 } }],
    soul: { name: '織蜘蛛の魂', tags: ['毒', '狡'], stats: { atk: 4, crit: .04 }, skill: { id: 'web', name: '絡め糸', desc: '糸を広げ、敵を2秒間拘束する', cd: 13, fx: { kind: 'cone', range: 8, arc: 1.2, mult: .6, status: { type: 'stun', dur: 2, power: 1 } } } },
  },
  mistfairy: {
    name: '霧妖精', floor: 2, grade: 3, tribe: 'fairy', intellect: 2, stance: 'timid', shape: 'fairy', color: 0x9fe0ff, size: 0.55, flying: true, style: 'fairy',
    hp: 120, atk: 16, def: 1, spd: 6.2, traits: T(.3, .25, .6, .4, .5, 1, .3, .7), gold: [8, 16],
    moves: [{ kind: 'proj', count: 3, spread: .5, speed: 12, range: 12, mult: .6, windup: .5, cd: 2.6 }],
    soul: { name: '霧妖精の魂', tags: ['霊', '疾'], stats: { spd: .4, cdr: .06 }, skill: { id: 'blink', name: '霧渡り', desc: '前方へ瞬間移動し、1.5秒間狙われなくなる', cd: 9, fx: { kind: 'blink', dist: 9, hide: 1.5 } } },
  },
  lizardman: {
    name: 'リザードマン', floor: 2, grade: 4, tribe: 'lizard', intellect: 2, stance: 'neutral', shape: 'biped', color: 0x3f8f86, size: 1.2, weapon: 'spear', tail: true, style: 'lizard',
    hp: 330, atk: 24, def: 8, spd: 4.4, traits: T(.8, .5, .4, .2, .7, .4, .95, .2), gold: [12, 24],
    moves: [{ kind: 'melee', range: 3.2, arc: .9, mult: 1.1, windup: .5, cd: 1.7 }, { kind: 'charge', dist: 7, speed: 14, mult: 1.3, windup: .6, cd: 6 }],
    soul: { name: '鱗武者の魂', tags: ['鱗', '武'], stats: { def: 6, atk: 4 }, skill: { id: 'scale', name: '鱗の構え', desc: '5秒間、最大HP25%分の盾を得て攻撃+15%', cd: 16, fx: { kind: 'shield', pct: .25, dur: 5, stats: { atk: 1.15 } } } },
  },
  wraith: {
    name: '沼の亡霊', floor: 2, grade: 4, tribe: 'undead', intellect: 1, stance: 'aggro', shape: 'ghost', color: 0xb8c8e8, size: 1.1, flying: true, style: 'ghost',
    hp: 230, atk: 24, def: 2, spd: 3.6, traits: T(.95, .7, .1, .1, .1, .3, .3, .3), gold: [8, 18],
    moves: [{ kind: 'proj', count: 1, spread: 0, speed: 10, range: 13, mult: 1.1, windup: .7, cd: 2.6, homing: 1.6 }, { kind: 'nova', radius: 3.2, mult: .9, windup: .8, cd: 6, range: 3 }],
    soul: { name: '亡霊の魂', tags: ['霊', '闇'], stats: { atk: 5, leech: .03 }, skill: { id: 'drain', name: '魂啜り', desc: '周囲の敵から生命を吸い取る', cd: 11, fx: { kind: 'nova', radius: 5, mult: 1.2, leech: .5 } } },
  },
  troll: {
    name: '苔トロル', floor: 2, grade: 5, tribe: 'troll', intellect: 1, stance: 'neutral', shape: 'golem', color: 0x64793f, size: 1.8, style: 'troll',
    hp: 640, atk: 32, def: 7, spd: 3.2, regen: .012, traits: T(.8, .5, .35, .8, .4, .5, .3, .05), gold: [22, 40],
    moves: [{ kind: 'melee', range: 3.4, arc: 1.8, mult: 1.1, windup: .75, cd: 2.2, kb: 5 }, { kind: 'nova', radius: 4.6, mult: 1.2, windup: 1.1, cd: 8, range: 4 }],
    soul: { name: '苔巨人の魂', tags: ['剛', '再生'], stats: { hp: 80, regen: .004 }, skill: { id: 'quake', name: '大地割り', desc: '周囲を叩きつけ、敵を1.2秒気絶させる', cd: 13, fx: { kind: 'nova', radius: 5.5, mult: 1.9, status: { type: 'stun', dur: 1.2, power: 1 } } } },
  },
  arachne: {
    name: '霧の女王アラクネ', floor: 2, grade: 5, boss: true, tribe: 'spider', intellect: 2, stance: 'aggro', shape: 'spider', color: 0x8a3f6b, size: 2.2, crown: true, style: 'queen',
    hp: 2300, atk: 33, def: 9, spd: 4.4, traits: T(.7, .6, .2, .5, .6, .7, .6, .9), gold: [180, 240],
    moves: [
      { kind: 'melee', range: 3.6, arc: 1.7, mult: 1, windup: .55, cd: 1.8, status: { type: 'poison', dur: 4, power: .15 } },
      { kind: 'proj', count: 5, spread: 1.0, speed: 12, range: 16, mult: .7, windup: .8, cd: 5, status: { type: 'slow', dur: 2, power: .5 } },
      { kind: 'zone', radius: 4, dur: 7, mult: .35, windup: .9, cd: 10, at: 'target', range: 16, status: { type: 'poison', dur: 3, power: .2 } },
      { kind: 'summon', species: 'webspider', n: 2, windup: 1.3, cd: 32, below: .6 },
    ],
    soul: { name: '霧女王の魂', tags: ['毒', '王'], stats: { atk: 7, cdr: .08 }, skill: { id: 'miasma', name: '女王の瘴気', desc: '広範囲の敵に猛毒と鈍足', cd: 18, fx: { kind: 'nova', radius: 8, mult: 1.0, status: { type: 'poison', dur: 8, power: .5 }, status2: { type: 'slow', dur: 4, power: .5 } } } },
  },

  // ───────── 第三階層 ─────────
  salamander: {
    name: '火蜥蜴', floor: 3, grade: 4, tribe: 'salamander', intellect: 0, stance: 'neutral', shape: 'quad', color: 0xe0672f, size: 1.0, glow: true, tailLong: true,
    hp: 340, atk: 27, def: 6, spd: 4.6, traits: T(.6, .5, .2, .4, .2, .6, .1, .2), gold: [12, 22],
    moves: [{ kind: 'cone', range: 5, arc: 1.0, mult: .9, windup: .7, cd: 3.4, status: { type: 'burn', dur: 3, power: .2 } }, { kind: 'melee', range: 2.1, arc: 1.3, mult: 1, windup: .4, cd: 1.5 }],
    soul: { name: '火蜥蜴の魂', tags: ['炎', '鱗'], stats: { atk: 6, def: 3 }, skill: { id: 'breath', name: '火炎の息', desc: '前方を焼き、火傷を負わせる', cd: 8, fx: { kind: 'cone', range: 7, arc: 1.2, mult: 1.6, status: { type: 'burn', dur: 4, power: .3 } } } },
  },
  harpy: {
    name: 'ハーピー', floor: 3, grade: 4, tribe: 'harpy', intellect: 2, stance: 'aggro', shape: 'flyer', color: 0xc78fb0, size: 1.05, flying: true, pack: true, style: 'harpy',
    hp: 270, atk: 26, def: 3, spd: 6.4, traits: T(.4, .6, .15, .95, .5, .8, .1, .85), gold: [18, 34],
    moves: [{ kind: 'charge', dist: 9, speed: 17, mult: 1.1, windup: .6, cd: 3.2 }, { kind: 'proj', count: 3, spread: .4, speed: 17, range: 13, mult: .6, windup: .5, cd: 3 }],
    soul: { name: '鷲女の魂', tags: ['疾', '狡'], stats: { spd: .6, crit: .05 }, skill: { id: 'feather', name: '羽刃の嵐', desc: '全方位に12枚の羽を放つ', cd: 10, fx: { kind: 'proj', count: 12, spread: 6.283, speed: 18, range: 12, mult: .9 } } },
  },
  magmahound: {
    name: '溶岩犬', floor: 3, grade: 5, tribe: 'hound', intellect: 1, beast: true, stance: 'aggro', shape: 'quad', color: 0x7a2a1c, size: 1.15, glow: true, pack: true,
    hp: 420, atk: 33, def: 6, spd: 6.1, traits: T(.75, .85, .2, .3, .9, .3, .3, .4), eats: ['salamander'], gold: [14, 26],
    moves: [{ kind: 'charge', dist: 7, speed: 16, mult: 1.2, windup: .45, cd: 3, status: { type: 'burn', dur: 2, power: .2 } }, { kind: 'melee', range: 2.2, arc: 1.3, mult: 1, windup: .35, cd: 1.4 }],
    soul: { name: '炎狼の魂', tags: ['炎', '獣', '群'], stats: { atk: 8, spd: .2 }, skill: { id: 'flamerush', name: '炎走り', desc: '突進の軌跡に炎を残す', cd: 9, fx: { kind: 'charge', dist: 10, speed: 24, mult: 1.6, trail: { radius: 1.8, dur: 4, mult: .4, status: { type: 'burn', dur: 3, power: .3 } } } } },
  },
  rockgolem: {
    name: '晶岩ゴーレム', floor: 3, grade: 5, tribe: 'golem', intellect: 0, construct: true, stance: 'neutral', shape: 'golem', color: 0x8c8577, size: 1.9, crystal: 0xff8a3c,
    hp: 760, atk: 38, def: 18, spd: 2.6, traits: T(1, .3, .1, 0, .9, .1, .5, 0), gold: [20, 38],
    moves: [{ kind: 'melee', range: 3.4, arc: 1.8, mult: 1.1, windup: .85, cd: 2.4, kb: 6 }, { kind: 'nova', radius: 5, mult: 1.3, windup: 1.2, cd: 9, range: 4.5 }],
    soul: { name: '晶岩の魂', tags: ['剛', '鱗'], stats: { hp: 70, def: 9 }, skill: { id: 'fortress', name: '岩鎧', desc: '6秒間、最大HP45%分の盾を得る', cd: 20, fx: { kind: 'shield', pct: .45, dur: 6 } } },
  },
  orcwarrior: {
    name: 'オーク戦士', floor: 3, grade: 5, tribe: 'orc', intellect: 2, stance: 'aggro', shape: 'biped', color: 0x6f8a55, size: 1.45, weapon: 'axe', pack: true, style: 'orc',
    hp: 540, atk: 36, def: 9, spd: 4.3, traits: T(.9, .8, .25, .5, .75, .4, .75, .2), gold: [20, 36],
    moves: [{ kind: 'melee', range: 2.9, arc: 1.8, mult: 1.1, windup: .55, cd: 1.8, kb: 3 }, { kind: 'leap', range: 8, radius: 2.8, mult: 1.4, windup: .8, cd: 7 }],
    soul: { name: '豪鬼の魂', tags: ['鬼', '武'], stats: { atk: 9, hp: 30 }, skill: { id: 'rage', name: '狂戦士化', desc: '10秒間、攻撃+60%・被ダメージ+20%', cd: 24, fx: { kind: 'buff', stats: { atk: 1.6, def: .5 }, dur: 10 } } },
  },
  darkknight: {
    name: '黒騎士', floor: 3, grade: 6, tribe: 'knight', intellect: 2, stance: 'neutral', shape: 'biped', color: 0x2c2f3e, size: 1.35, weapon: 'sword', cape: 0x7a1020, style: 'knight',
    hp: 780, atk: 44, def: 14, spd: 4.8, traits: T(.95, .5, .3, .1, .6, .3, 1, .3), gold: [30, 55],
    moves: [{ kind: 'melee', range: 3.2, arc: 1.7, mult: 1.1, windup: .45, cd: 1.5 }, { kind: 'proj', count: 1, spread: 0, speed: 18, range: 14, mult: 1.2, windup: .7, cd: 5, pierce: true, r: 1.1 }],
    soul: { name: '黒騎士の魂', tags: ['武', '闇'], stats: { atk: 9, crit: .06 }, skill: { id: 'crescent', name: '月影斬', desc: '巨大な斬撃波を放つ', cd: 9, fx: { kind: 'proj', count: 1, spread: 0, speed: 22, range: 18, mult: 2.6, pierce: true, r: 1.8 } } },
  },
  wyvern: {
    name: 'ワイバーン', floor: 3, grade: 7, tribe: 'dragon', intellect: 1, beast: true, stance: 'aggro', shape: 'dragon', color: 0x9c5a3c, size: 2.0, flying: true,
    hp: 1250, atk: 50, def: 13, spd: 5.2, traits: T(.85, .75, .1, .6, .4, .3, .3, .4), gold: [55, 90],
    moves: [{ kind: 'melee', range: 3.6, arc: 1.5, mult: 1, windup: .5, cd: 1.7 }, { kind: 'charge', dist: 14, speed: 20, mult: 1.3, windup: .9, cd: 6, kb: 5 }, { kind: 'proj', count: 3, spread: .4, speed: 15, range: 16, mult: .8, windup: .7, cd: 5, status: { type: 'burn', dur: 3, power: .2 } }],
    soul: { name: '飛竜の魂', tags: ['竜', '疾'], stats: { atk: 11, spd: .4 }, skill: { id: 'dive', name: '飛竜急襲', desc: '空へ跳び、広範囲に急降下攻撃', cd: 12, fx: { kind: 'leap', range: 14, radius: 4.5, mult: 2.8, status: { type: 'burn', dur: 3, power: .3 } } } },
  },
  flamedragon: {
    name: '焔竜ヴァルガ', floor: 3, grade: 7, boss: true, tribe: 'dragon', intellect: 2, stance: 'aggro', shape: 'dragon', color: 0xb8261a, size: 3.2, flying: true, crown: true, glow: true, style: 'dragon',
    hp: 4200, atk: 54, def: 16, spd: 4.6, traits: T(.95, .7, .2, .7, .3, .7, .9, .5), gold: [350, 450],
    moves: [
      { kind: 'melee', range: 4.8, arc: 1.8, mult: 1, windup: .6, cd: 1.9, kb: 4 },
      { kind: 'cone', range: 10, arc: 1.0, mult: 1.2, windup: 1.0, cd: 6, status: { type: 'burn', dur: 4, power: .2 } },
      { kind: 'leap', range: 16, radius: 5, mult: 1.5, windup: 1.1, cd: 9 },
      { kind: 'proj', count: 8, spread: 6.283, speed: 11, range: 18, mult: .8, windup: .9, cd: 8, below: .6 },
    ],
    soul: { name: '焔竜の魂', tags: ['竜', '炎', '王'], stats: { atk: 14, hp: 60 }, skill: { id: 'inferno', name: '焔獄', desc: '周囲を炎獄で包み、焼き続ける', cd: 24, fx: { kind: 'nova', radius: 8, mult: 2.4, status: { type: 'burn', dur: 6, power: .5 }, zone: { radius: 7, dur: 6, mult: .5 } } } },
  },
};
for (const [id, s] of Object.entries(SPECIES)) s.id = id;

export const SPECIES_BY_FLOOR = (f) => Object.values(SPECIES).filter((s) => s.floor === f);

/** 魂の共鳴：同じ系統タグの魂を複数持つと発動（ビルドの軸） */
export const RESONANCE = {
  獣: { 2: { atk: .10, spd: .05 }, 3: { atk: .22, spd: .10 }, text: '攻撃・速度' },
  群: { 2: { allyAtk: .35 }, 3: { allyAtk: .8 }, text: '仲間・召喚の攻撃' },
  再生: { 2: { regen: .006 }, 3: { regen: .015 }, text: 'HP自然回復' },
  粘: { 2: { hpPct: .15 }, 3: { hpPct: .3 }, text: '最大HP' },
  疾: { 2: { spd: .12, dodge: .25 }, 3: { spd: .2, dodge: .5 }, text: '速度・回避の軽さ' },
  鬼: { 2: { atk: .15, leech: .02 }, 3: { atk: .3, leech: .05 }, text: '攻撃・吸血' },
  狡: { 2: { crit: .10 }, 3: { crit: .20, critDmg: .4 }, text: '会心' },
  武: { 2: { basic: .20 }, 3: { basic: .45 }, text: '通常攻撃' },
  剛: { 2: { hpPct: .12, def: .15 }, 3: { hpPct: .25, def: .35 }, text: '最大HP・防御' },
  毒: { 2: { dot: .5 }, 3: { dot: 1.2 }, text: '継続ダメージ' },
  炎: { 2: { dot: .4, skill: .10 }, 3: { dot: .9, skill: .25 }, text: '継続・スキル威力' },
  霊: { 2: { cdr: .15 }, 3: { cdr: .28 }, text: '再使用短縮' },
  闇: { 2: { leech: .05 }, 3: { leech: .10 }, text: '吸血' },
  鱗: { 2: { def: .3 }, 3: { def: .65 }, text: '防御' },
  王: { 2: { skill: .25, cdr: .1 }, 3: { skill: .5, cdr: .2 }, text: 'スキル威力・再使用' },
  竜: { 2: { atk: .2, skill: .2 }, 3: { atk: .4, skill: .4 }, text: '攻撃・スキル威力' },
};

export const STATUS_NAMES = { poison: '毒', burn: '火傷', slow: '鈍足', stun: '気絶', fear: '恐慌' };
