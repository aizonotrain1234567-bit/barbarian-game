import { derive } from './progression.js';
const VERSION = 1;
/** 階層内のモンスター個体の心は保存しない（位置・記憶は入り直しで初期化）。人物の関係・記憶と世界の進行は残す。 */
export function serialize(w) {
  const p = w.player;
  const P = Object.fromEntries(['x', 'z', 'floor', 'hp', 'level', 'exp', 'totalExp', 'gold', 'weapon', 'armor', 'souls', 'pending', 'bestiary', 'items', 'explored', 'found', 'maxFloor', 'soulsFound', 'crimes'].map((k) => [k, p[k]]));
  return { version: VERSION, time: w.time, month: w.month, startFloor: w.startFloor, monthStart: w.monthStart, lastHour: w.lastHour, ids: w.ids, rng: w.rng.getState(), floors: w.floors, tribes: w.tribes, cleared: w.cleared ?? null, stats: { kills: w.stats.kills, deaths: w.stats.deaths }, player: P,
    npcs: w.npcs.map((n) => ({ id: n.id, floor: n.floor, x: n.x, z: n.z, hp: n.hp, gold: n.gold, items: n.items, dead: n.dead, backAt: n.backAt ?? 0, leader: n.leader === 'player' ? 'player' : null, stolen: n.stolen ?? 0, mind: { rel: n.mind.rel, mem: n.mind.mem, stance: n.mind.stance } })) };
}
export function restore(w, d) {
  if (!d || d.version !== VERSION) return false;
  Object.assign(w, { time: d.time, month: d.month, startFloor: d.startFloor ?? 1, monthStart: d.monthStart, lastHour: d.lastHour, ids: d.ids, floors: d.floors, tribes: d.tribes, cleared: d.cleared ?? undefined });
  w.rng.setState(d.rng); Object.assign(w.stats, d.stats);
  for (const s of d.npcs) { const n = w.npcs.find((x) => x.id === s.id); if (!n) continue; Object.assign(n.mind, s.mind); w.placeNpc(n, s.floor, null); Object.assign(n, { x: s.x, z: s.z, hp: Math.min(n.maxHp, s.hp), gold: s.gold, items: s.items, dead: s.dead, backAt: s.backAt, leader: s.leader, stolen: s.stolen }); if (n.adventurer) n.home = { x: s.x, z: s.z }; }
  const { x, z, floor, ...rest } = d.player, p = w.player; Object.assign(p, rest);
  w.companionsRestore = true; w.enterFloor(floor, 'entry');
  p.x = p.px = x; p.z = p.pz = z; if (w.map.blocked(x, z)) Object.assign(p, w.map.nearestOpen(x, z));
  derive(p); p.hp = Math.min(p.maxHp, Math.max(1, d.player.hp)); w.events.length = 0; return true;
}
