// 使い方: node tools/playtest.mjs [方針|all] [回数] [分]   方針ごとに別プロセスで並列実行
import { fork } from 'node:child_process';
import os from 'node:os';
import { Bot, POLICIES } from './bot.mjs';
if (process.send) {
  process.on('message', ({ pol, seed, min }) => { const t = performance.now(), b = new Bot(seed, pol); let r; try { r = b.run(min); } catch (e) { r = { error: e.stack }; } process.send({ pol, seed, sec: +((performance.now() - t) / 1000).toFixed(1), acts: b.m.acts, ...r }); });
} else {
  const [only = 'all', n = 3, min = 85] = process.argv.slice(2), jobs = [];
  for (const pol of Object.keys(POLICIES)) if (only === 'all' || only.split(',').includes(pol)) for (let s = 1; s <= +n; s++) jobs.push({ pol, seed: s * 13, min: +min });
  const out = []; let live = 0;
  const show = () => { let bad = 0; for (const pol of Object.keys(POLICIES)) { const R = out.filter((r) => r.pol === pol).sort((a, b) => a.seed - b.seed); if (!R.length) continue; console.log(`\n== ${pol}：${POLICIES[pol].desc}`); for (const r of R) { if (r.error) { bad++; console.log('  ERROR', r.seed, r.error); continue; }
    console.log(`  #${r.seed} ${r.min}分/${r.day}日 到達${r.maxFloor}F Lv${r.lv} EXP${r.totalExp} 種${r.species}/24 討伐${r.kills} 死${r.deaths}${JSON.stringify(r.deathsBy)} 魂${r.found}[${r.souls.join(',')}] 金${r.gold} 装備+${r.gear} TTK${r.ttk} 構成${JSON.stringify(r.mix)} 到着分${JSON.stringify(r.floorAt)} 門${JSON.stringify(r.portals)} 踏破${r.cleared} AI判断${r.ai.decided}(棄却${r.ai.rejected}) ${r.sec}s`); if (process.env.V) console.log('     ', JSON.stringify(r.acts)); } } process.exit(bad ? 1 : 0); };
  const next = (c) => { const j = jobs.shift(); if (j) c.send(j); else { c.kill(); if (!--live) show(); } };
  for (let i = 0; i < Math.min(jobs.length, os.cpus().length) || i < 1; i++) { live++; const c = fork(new URL(import.meta.url)); c.on('message', (r) => { out.push(r); next(c); }); next(c); }
}
