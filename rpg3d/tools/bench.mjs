// 負荷計測： node tools/bench.mjs
import { Bot } from './bot.mjs';
const b = new Bot(21, 'balanced'), T = [], s0 = { ...b.w.ai.stats }; const m0 = process.memoryUsage().heapUsed;
for (let i = 0; i < 30 * 60 * 10; i++) { const t = performance.now(); b.step(); T.push(performance.now() - t); }
T.sort((x, y) => x - y); const q = (p) => T[Math.floor(T.length * p)].toFixed(3);
console.log(`論理1刻み(予算33.3ms) 平均${(T.reduce((a, c) => a + c) / T.length).toFixed(3)}ms p50 ${q(.5)} p99 ${q(.99)} 最大 ${T.at(-1).toFixed(2)}ms`);
console.log(`AI判断 ${((b.w.ai.stats.decided - s0.decided) / 10).toFixed(1)}件/分　却下 ${b.w.ai.stats.rejected}　個体 ${b.w.ents.length}　ヒープ増 ${((process.memoryUsage().heapUsed - m0) / 1e6).toFixed(1)}MB`);
