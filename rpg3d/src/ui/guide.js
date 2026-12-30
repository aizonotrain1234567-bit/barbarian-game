// 次に何をすればよいか（目的・目印）と、行動した時だけ消える短い手引き
import { floorClosed, sealsDone, sealsNeeded } from '../core/season.js';
import { SPEC } from '../core/config.js';
import { SPECIES } from '../data/species.js';
export function objective(w) {
  const p = w.player, f = p.floor, m = w.map, d = (q) => Math.hypot(q.x - p.x, q.z - p.z), marks = []; let text = '';
  for (const c of w.companions()) if (d(c) > 25) marks.push({ x: c.x, z: c.z, name: c.name, kind: 'ally' });
  if (!f) { if (floorClosed(w, 1)) text = '今月の挑戦は終了。宿屋ミラに話し、次の開催まで休む'; else { const g = m.poi.gate; text = '準備を整え、ダンジョン門から第一階層へ'; marks.unshift({ ...g, name: 'ダンジョン門' }); } if (floorClosed(w, 1)) { const i = w.get('mira'); if (i) marks.unshift({ x: i.x, z: i.z, name: '宿屋ミラ' }); } return { text, marks }; }
  const F = w.floors[f], n = sealsDone(w, f), N = sealsNeeded(w, f), P = m.poi.portal, fd = p.found[f] ?? {};
  if (!F.portal && n < N) { const L = m.pois.filter((q) => q.kind === 'seal' && !F.seals[q.id]).sort((a, b) => d(a) - d(b)); text = `封印碑を起動する（${n}/${N}）`; const s = L[0]; marks.unshift({ x: s.x, z: s.z, name: fd[s.id] ? s.name : '封印碑の気配', vague: !fd[s.id] }); }
  else if (!F.portal) { const b = w.ents.find((e) => e.boss && !e.dead); text = b ? `${SPECIES[b.species].name}の守るポータルを開放する` : 'ポータルを開放する'; marks.unshift({ x: P.x, z: P.z, name: 'ポータル' }); }
  else if (f < SPEC.IMPLEMENTED_FLOORS) { const left = [...new Set(m.spawnSlots.map((s) => s.species))].filter((s) => !p.bestiary[s]?.first).length; text = `ポータルから第${f + 1}階層へ${left ? `（この階層の未討伐 ${left}種）` : ''}`; marks.unshift({ x: P.x, z: P.z, name: `第${f + 1}階層へ` }); }
  else { const left = Object.keys(SPECIES).filter((s) => !p.bestiary[s]?.first).length; text = left ? `三階層踏破！　未討伐 ${left}種と魂を狙う` : '三階層踏破・全種討伐！　閉鎖まで魂を集める'; }
  return { text, marks };
}
export class Hints {
  constructor(done, touch) { this.done = done; this.touch = touch; }
  steps = [
    ['move', (w) => true, () => (this.touch() ? '左側をなぞって移動、右側をなぞって視点操作' : 'WASDで移動。画面をクリックするとマウスで視点が動く（Escで解除）')],
    ['talk', (w) => w.ents.some((e) => e.kind === 'npc' && dist(e, w.player) < 6), () => (this.touch() ? '「話す・動作」で自由に話しかけられる。文章でも、身ぶりでも' : 'T で自由に話しかけられる。文章でも、身ぶりでも')],
    ['attack', (w) => w.player.floor > 0 && w.nearestFoe(w.player, 14), () => (this.touch() ? '「攻撃」を押し続けると連続攻撃。赤い範囲が出たら「回避」' : '左クリックで攻撃。地面の赤い範囲が敵の予告、Spaceで回避')],
    ['camp', (w) => w.player.floor > 0 && w.map.pois.some((q) => q.kind === 'camp' && dist(q, w.player) < 7), () => '野営地では体力が早く回復し、武具の強化と補給ができる'],
    ['skill', (w) => w.player.skills.length > 0, () => (this.touch() ? '魂の技を手に入れた。下の技ボタンで使う' : '魂の技を手に入れた。1キーで使う')],
    ['parley', (w) => w.ents.some((e) => e.kind === 'monster' && e.canSpeak && !e.dead && e.hp < e.maxHp * .4 && dist(e, w.player) < 12), () => '弱った相手には言葉も通じる。降伏を迫る、見逃す、仲間に誘う…'],
  ];
  current(w) { if (this.cur && !this.done[this.cur[0]]) { if (w.time - this.at > 14) this.finish(this.cur[0]); else return this.cur[2](); } this.cur = this.steps.find(([k, f]) => !this.done[k] && f(w)); this.at = w.time; return this.cur ? this.cur[2]() : null; }
  finish(k) { this.done[k] = 1; if (this.cur?.[0] === k) this.cur = null; }
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
