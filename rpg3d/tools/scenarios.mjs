// 想定外行動の観察用：node tools/scenarios.mjs [seed数]
import { World } from '../src/core/world.js';
import { setStance } from '../src/core/relations.js';

export function arena(seed, list, floor = 1) {
  const w = new World({ seed }); w.enterFloor(floor, 'camp'); for (let i = 0; i < 3; i++) w.step();
  const p = w.player, c = w.map.poi.camp; w.ents = w.ents.filter((e) => e === p); w.byId = new Map([[p.id, p]]);
  for (const n of w.npcs) if (n.floor === floor) n.floor = -1;
  p.x = c.x; p.z = c.z; p.yaw = 0;
  const ms = list.map(([s, d = 5, a = 0]) => {
    const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d, n = w.npcs.find((n) => n.id === s);
    if (n) { w.placeNpc(n, floor, 'camp'); n.x = x; n.z = z; n.home = { x, z }; return n; }
    return w.spawnAt(s, x, z);
  });
  w.step(); return { w, p, ms };
}
export const run = (w, s, cmd) => { for (let i = 0; i < s * 30 && !w.player.dead; i++) w.step(1 / 30, typeof cmd === 'function' ? cmd(i) : cmd); };

const S = {
  'ゴブリン瀕死で様子見': ['goblin', ({ w, ms: [m] }) => { m.hp = m.maxHp * .4; w.player.lock = m.id; w.player.atkReady = 0; run(w, .6, { attack: true }); run(w, 6); }],
  'ゴブリンに「降伏しろ、殺すぞ！」': ['goblin', ({ w, ms: [m] }) => { m.hp *= .35; w.player.lock = m.id; w.express('降伏しろ、さもないと殺すぞ！'); run(w, 6); }],
  'ゴブリンに「一緒に王を倒そう。金ならやる」': ['goblin', ({ w, ms: [m] }) => { w.player.lock = m.id; w.express('一緒にガズを倒そう。金なら山分けだ'); run(w, 5); }],
  'コボルトに「一緒に猪を倒そう」': ['kobold', ({ w, ms: [m] }) => { w.player.lock = m.id; w.express('一緒に大猪を倒そう！'); run(w, 5); }],
  '狼に肉を投げる': ['graywolf', ({ w }) => { w.player.sheathed = true; w.throwItem('meat'); run(w, 9); }],
  '狼の前で踊る': ['graywolf', ({ w }) => { w.express('突然くるくる踊り出す', { act: true }); run(w, 4); }],
  'リザードマンの前で武器を収める': ['lizardman', ({ w, ms: [m] }) => { setStance(w, m, 'player', 'enemy', 60); w.toggleSheath(); run(w, 6); }, 2],
  'ゴブリンの前で死んだふり': ['goblin', ({ w }) => { w.express('死んだふりをする', { act: true }); run(w, 5); }],
  'トロルに「お前の歯、虫歯だぞ」': ['troll', ({ w, ms: [m] }) => { w.player.lock = m.id; w.express('お前の歯、虫歯だぞ'); run(w, 5); }, 2],
  'リナを殴る(宣言後)': ['rina', ({ w, ms: [m] }) => { w.player.lock = m.id; w.menace(); run(w, .5); m.x = w.player.x; m.z = w.player.z + 2; run(w, .5, { attack: true }); run(w, 6); }],
  'シアに「兄の行方を知ってる」': ['sia', ({ w, ms: [m] }) => { w.player.lock = m.id; w.express('お兄さんを知ってるよ'); run(w, 4); }],
  'カイに「封印碑まで案内して」': ['kai', ({ w, ms: [m] }) => { w.player.lock = m.id; w.express('封印碑まで案内して'); run(w, 6); }],
  'ボルドに「助けて、囲まれてる！」': ['bold', ({ w, ms: [m] }) => { w.spawnAt('graywolf', w.player.x + 4, w.player.z); w.express('一緒に戦って！助けて！'); run(w, 6); }],
  '焔竜に「可愛いね」': ['flamedragon', ({ w, ms: [m] }) => { w.player.lock = m.id; w.express('かわいいね、撫でてもいい？'); run(w, 4); }, 3],
  '黒騎士に土下座': ['darkknight', ({ w, ms: [m] }) => { setStance(w, m, 'player', 'enemy', 60); w.player.sheathed = true; w.express('武器を捨てて土下座する', { act: true }); run(w, 5); }, 3],
  'ハーピーに「金を出せ」': ['harpy', ({ w, ms: [m] }) => { m.hp *= .3; w.player.lock = m.id; w.express('有り金を全部よこせ！'); run(w, 5); }, 3],
};
if (process.argv[1]?.endsWith('scenarios.mjs')) {
  const N = +process.argv[2] || 3;
  for (const [name, [who, fn, floor]] of Object.entries(S)) {
    console.log('\n■ ' + name);
    for (let s = 1; s <= N; s++) { const A = arena(s * 7, [[who, 4]], floor); fn(A); console.log('  ' + A.w.ai.log.map((l) => `${l.name}[${l.trig}→${l.act}] ${l.say ?? ''} <${l.reason}>`).join('\n   ') + `  HP${Math.round(A.p.hp)}`); }
  }
}
