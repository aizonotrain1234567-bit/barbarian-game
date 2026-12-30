// 月次開催・階層閉鎖・ポータル/封印碑・画面外の冒険者の進行
import { HOUR, SPEC, TUNING } from './config.js';
import { ADVENTURERS } from '../data/npcs.js';
import { gainExp } from './progression.js';
import { adjust } from './relations.js';

export const elapsedDays = (w) => (w.time - w.monthStart) / TUNING.DAY_SECONDS;
/** 節目から始めた月は、始めた階層を1番目として数える。第1階層から始めた月は確定仕様の式そのまま。月末より後にはならない */
export const closeDayOf = (w, f) => Math.min(SPEC.closeDay(Math.max(1, f - w.startFloor + 1)), TUNING.MONTH_DAYS);
/** 始めた階層より手前は、その月は閉じている */
export const floorClosed = (w, f) => f > 0 && (f < w.startFloor || elapsedDays(w) >= closeDayOf(w, f));
/** 街の門は、最初の階層が閉じる日（どこから始めても7日目）に閉まる */
export const gateClosed = (w) => elapsedDays(w) >= SPEC.closeDay(1);
/** 選べる開始階層。到達した最深階層から決まるので、別の記録は持たない */
export function startFloors(w) {
  const L = [1]; for (let f = 1 + TUNING.MILESTONE; f <= Math.min(w.player.maxFloor ?? 1, SPEC.IMPLEMENTED_FLOORS); f += TUNING.MILESTONE) L.push(f);
  return L;
}
export const isMilestone = (f) => f > 1 && (f - 1) % TUNING.MILESTONE === 0;
export const nextMilestone = (f) => f - ((f - 1) % TUNING.MILESTONE) + TUNING.MILESTONE;
/** 門から迷宮に入る。入った時点でその月の開始階層が決まる */
export function enterDungeon(w, f = 1) {
  if (w.player.floor !== 0 || gateClosed(w) || !startFloors(w).includes(f)) return false;
  w.startFloor = f;
  for (let i = 1; i < f; i++) w.floors[i].closed = true;
  for (const n of w.npcs) if (n.adventurer && n.floor > 0 && n.floor < f) w.placeNpc(n, f, 'entry'); // 競う相手も同じ節目に集まる
  w.enterFloor(f, 'entry');
  return true;
}
export const secondsToClose = (w, f) => closeDayOf(w, f) * TUNING.DAY_SECONDS - (w.time - w.monthStart);

export function newMonth(w, first) {
  w.startFloor = 1;
  if (!first) { w.month++; w.monthStart += TUNING.MONTH_DAYS * TUNING.DAY_SECONDS; if (w.time < w.monthStart) w.time = w.monthStart; }
  for (let f = 1; f <= SPEC.IMPLEMENTED_FLOORS; f++) {
    const map = w.mapOf(f);
    w.floors[f] = {
      seals: Object.fromEntries(map.pois.filter((p) => p.kind === 'seal').map((p) => [p.id, null])),
      portal: null, chests: {}, slots: {}, warned: {}, closed: false,
    };
  }
  for (const n of w.npcs) if (n.adventurer) { w.reviveNpc(n); w.placeNpc(n, 1, 'entry'); }
  if (!first) w.log(`第${w.month}月のダンジョンが開いた。封印もポータルも元通りだ`, 'great');
}

export function tickSeason(w) {
  for (let f = 1; f <= SPEC.IMPLEMENTED_FLOORS; f++) {
    const F = w.floors[f];
    if (F.closed) continue;
    const left = secondsToClose(w, f);
    if (left <= 0) { closeFloor(w, f); continue; }
    if (w.player.floor === f) for (const [h, label] of [[24, '1日'], [6, '6時間'], [1, '1時間']]) if (left < h * HOUR() && !F.warned[h]) { F.warned[h] = 1; w.log(`第${f}階層の閉鎖まであと${label}。閉鎖時は街へ強制帰還となる`, 'warn'); }
  }
  if (elapsedDays(w) >= TUNING.MONTH_DAYS) newMonth(w);
  const h = Math.floor((w.time - w.monthStart) / HOUR());
  if (h !== w.lastHour) { w.lastHour = h; hourly(w); }
}
function closeFloor(w, f) {
  w.floors[f].closed = true;
  w.log(`第${f}階層が閉鎖された`, 'warn');
  for (const n of w.npcs) if (n.floor === f && n.adventurer) w.placeNpc(n, 0, 'square');
  if (w.player.floor === f) {
    w.enterFloor(0, 'square');
    w.fx({ type: 'forcedReturn', floor: f });
    w.log('光に包まれ、街へ強制帰還した', 'great');
  }
}

export const sealsDone = (w, f) => Object.values(w.floors[f].seals).filter(Boolean).length;
export const sealsNeeded = (w, f) => Object.keys(w.floors[f].seals).length;

export function activateSeal(w, f, id, who) {
  const F = w.floors[f];
  if (F.closed || !(id in F.seals) || F.seals[id]) return false;
  F.seals[id] = who.id;
  const name = w.mapOf(f).poi[id].name;
  if (w.player.floor === f || who === w.player) { w.log(`${who === w.player ? '' : who.name + 'が'}${name}を起動した（${sealsDone(w, f)}/${sealsNeeded(w, f)}）`, 'great'); w.fx({ type: 'seal', floor: f, id }); }
  if (who === w.player) w.percept({ type: 'achieve', actor: who, tags: { help: .2 }, x: who.x, z: who.z, radius: 30 });
  return true;
}
/** ポータルの最初の開放者だけが EXP1。以後は誰でも通れる。 */
export function openPortal(w, f, who) {
  const F = w.floors[f];
  if (F.closed || F.portal || sealsDone(w, f) < sealsNeeded(w, f)) return false;
  F.portal = { by: who.id, at: w.time };
  w.fx({ type: 'portalOpen', floor: f, by: who.id });
  if (who === w.player) gainExp(w, SPEC.PORTAL_FIRST_OPEN_EXP, `第${f}階層ポータルの最初の開放者`);
  else w.log(`${who.name}が第${f}階層のポータルを最初に開放した！　もう誰でも通れる`, 'great');
  if (f === SPEC.IMPLEMENTED_FLOORS) { w.cleared = w.cleared ?? { month: w.month, by: who.id, day: elapsedDays(w) }; w.fx({ type: 'cleared', by: who.id }); }
  for (const n of w.npcs) if (n.adventurer && who === w.player) adjust(n, who.id, { trust: n.id === 'rina' ? .02 : .08 });
  return true;
}
export function usePortal(w, who) {
  const f = who.floor, F = w.floors[f];
  if (!F?.portal) return 'closed';
  if (f + 1 > SPEC.IMPLEMENTED_FLOORS) return 'unimplemented';
  if (floorClosed(w, f + 1)) return 'nextClosed';
  if (who === w.player) w.enterFloor(f + 1, 'entry'); else w.placeNpc(who, f + 1, 'entry');
  return 'ok';
}

// 冒険者の予定表（日）。プレイヤーが出遅れると先を越される。
export const NPC_SCHEDULE = { 1: [2.6, 3.9, 5.1, 6.1], 2: [6.9, 7.6, 8.4, 9.1], 3: [10.1, 11.0, 11.8, 12.4] };
/** 節目から始めた月も、同じ調子で競ってくる */
export const scheduleOf = (w, f) => { const k = Math.max(1, f - w.startFloor + 1); return NPC_SCHEDULE[k] ?? NPC_SCHEDULE[3].map((d) => d + 3 * (k - 3)); };
export const NPC_LEADS = ['rina', 'bold', 'sia', 'kai'];

/** 1時間ごとの粗い進行。プレイヤーと同じ階層にいる者は実体で動くため対象外。 */
function hourly(w) {
  const d = elapsedDays(w);
  for (let f = 1; f <= SPEC.IMPLEMENTED_FLOORS; f++) {
    const F = w.floors[f];
    if (F.closed || w.player.floor === f) continue;
    const here = w.npcs.filter((n) => n.floor === f && !n.dead && n.adventurer);
    if (!here.length) continue;
    const leads = here.filter((n) => NPC_LEADS.includes(n.id)), sch = scheduleOf(w, f);
    if (leads.length) {
      Object.keys(F.seals).forEach((id, i) => { if (!F.seals[id] && d > sch[i] && w.rng() < .25) activateSeal(w, f, id, w.rng.pick(leads)); });
      if (!F.portal && d > sch[3] && w.rng() < .3) openPortal(w, f, leads.find((n) => n.id === 'rina') ?? leads[0]);
    }
    if (F.portal) for (const n of here) if (w.rng() < .35 && f < SPEC.IMPLEMENTED_FLOORS) usePortal(w, n);
    for (const n of here) { n.hp = Math.min(n.maxHp, n.hp + n.maxHp * .1); }
  }
  for (const n of w.npcs) if (n.backAt && n.backAt <= w.time) { w.reviveNpc(n); if (n.adventurer) w.placeNpc(n, n.floor || 1, 'camp'); }
}
export const isAdventurer = (id) => ADVENTURERS.some((a) => a.id === id);

/** 時間を飛ばす（宿で休む・次の開催を待つ・戦闘不能） */
export function skipTime(w, seconds) {
  let left = seconds; const h = HOUR();
  while (left > 0) { const s = Math.min(h, left); w.time += s; left -= s; tickSeason(w); }
}
