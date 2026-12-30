const T = (brave, aggr, kind, greed, loyal, curious, honor, cunning) => ({ brave, aggr, kind, greed, loyal, curious, honor, cunning });

// 冒険者は自分の目的で動く。プレイヤーが何もしなくても封印碑を起動し、ポータルを開けることがある。
export const ADVENTURERS = [
  { id: 'rina', name: 'リナ', job: '剣士', style: 'rina', color: 0xd9534f, hair: 0xf2c14e, weapon: 'sword', goal: 'glory', goalText: '一番乗りでポータルを開け、名を上げる',
    traits: T(.85, .55, .55, .3, .6, .6, .8, .2), hp: 240, atk: 17, def: 6, spd: 5.4, gold: 40, home: 'camp' },
  { id: 'bold', name: 'ボルド', job: '重戦士', style: 'bold', color: 0x4a6fa5, hair: 0x5a3a22, weapon: 'axe', goal: 'protect', goalText: '仲間も見知らぬ者も、生きて街へ帰す',
    traits: T(.8, .35, .85, .15, .95, .25, .85, .1), hp: 360, atk: 15, def: 11, spd: 4.4, gold: 30, home: 'camp' },
  { id: 'sia', name: 'シア', job: '治癒師', style: 'sia', color: 0xf0ead6, hair: 0x8fd3c8, weapon: 'staff', goal: 'search', goalText: '行方不明の兄の手がかりを探す', healer: true,
    traits: T(.35, .1, .95, .1, .75, .7, .6, .2), hp: 180, atk: 11, def: 4, spd: 4.9, gold: 25, home: 'camp' },
  { id: 'kai', name: 'カイ', job: '盗賊', style: 'kai', color: 0x3c4048, hair: 0x2b2b33, weapon: 'dagger', goal: 'wealth', goalText: '楽に大金を稼ぐ',
    traits: T(.4, .45, .3, .95, .25, .6, .15, .95), hp: 200, atk: 18, def: 4, spd: 6.0, gold: 60, home: 'wild' },
  { id: 'toto', name: 'トト', job: '行商人', style: 'toto', color: 0xc9a24b, hair: 0x7a4b2a, weapon: null, goal: 'trade', goalText: '危険地帯で商売して借金を返す', merchant: true,
    traits: T(.2, .05, .6, .75, .5, .7, .5, .5), hp: 170, atk: 7, def: 3, spd: 4.8, gold: 120, home: 'camp' },
];

export const TOWNSFOLK = [
  { id: 'goln', name: 'ゴルン', job: '鍛冶屋', style: 'goln', shop: 'smith', color: 0x7a4a2a, hair: 0x999999, weapon: 'club', at: [-14, -6],
    traits: T(.8, .4, .5, .4, .6, .3, .7, .1), hp: 320, atk: 20, def: 10, spd: 4.2, goalText: '良い武具を打つ' },
  { id: 'mira', name: 'ミラ', job: '宿屋の主人', style: 'mira', shop: 'inn', color: 0xa85d7a, hair: 0x6b3e26, at: [14, -6],
    traits: T(.45, .1, .9, .35, .7, .6, .6, .2), hp: 160, atk: 5, def: 2, spd: 4.4, goalText: '冒険者を元気に送り出す' },
  { id: 'elma', name: 'エルマ', job: 'ギルド受付', style: 'elma', shop: 'guild', color: 0x3e6f5c, hair: 0xd8c08a, at: [0, -15],
    traits: T(.55, .1, .7, .2, .7, .7, .8, .3), hp: 160, atk: 6, def: 2, spd: 4.6, goalText: '冒険者の生還率を上げる' },
  { id: 'pia', name: 'ピア', job: '道具屋', style: 'pia', shop: 'item', color: 0xe08b3a, hair: 0xb5482a, at: [-13, 9],
    traits: T(.3, .1, .6, .7, .4, .8, .4, .5), hp: 130, atk: 5, def: 1, spd: 4.9, goalText: '店を大きくする' },
  { id: 'guard1', name: '衛兵ダン', job: '衛兵', style: 'guard', color: 0x55606e, hair: 0x333333, weapon: 'spear', guard: true, at: [6, 15],
    traits: T(.85, .5, .5, .2, .85, .2, .8, .1), hp: 700, atk: 40, def: 16, spd: 5.6, goalText: '街の治安を守る' },
  { id: 'guard2', name: '衛兵ロウ', job: '衛兵', style: 'guard', color: 0x55606e, hair: 0x5a4030, weapon: 'spear', guard: true, at: [-6, 15],
    traits: T(.75, .45, .6, .2, .85, .3, .8, .1), hp: 700, atk: 40, def: 16, spd: 5.6, goalText: '街の治安を守る' },
];
export const NPC_BY_ID = Object.fromEntries([...ADVENTURERS, ...TOWNSFOLK].map((n) => [n.id, n]));

export const ITEMS = {
  potion: { name: '回復薬', desc: 'HPを45%回復。相手に渡して治療もできる', price: 25, use: 'heal' },
  meat: { name: '干し肉', desc: '獣の気を引く。差し出せば懐くことも。食べるとHP12%回復', price: 10, use: 'eat' },
  smoke: { name: '煙玉', desc: '周囲の敵が3秒間こちらを見失う', price: 20, use: 'smoke' },
};
