// 1ファイル版（dist/barbarian3d.html）を作る。ダブルクリックで遊べ、サーバーも通信も不要。
import { build } from 'esbuild'; import { mkdir, readFile, writeFile } from 'node:fs/promises'; import { fileURLToPath } from 'node:url';
const R = fileURLToPath(new URL('..', import.meta.url));
const js = (await build({ entryPoints: [R + 'src/app.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', charset: 'utf8', write: false, legalComments: 'none', alias: { three: R + 'node_modules/three/build/three.module.js' } })).outputFiles[0].text.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const css = (await build({ entryPoints: [R + 'src/ui/style.css'], minify: true, charset: 'utf8', write: false })).outputFiles[0].text;
const html = `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>魂喰らいの蛮族</title>
<meta name="claude:search" content="3D アクションRPG。月に一度開く迷宮の第一〜第三階層を攻略し、魂を集めて技を組む。魔物や冒険者は自由な発言や動作に自分で判断して反応する。">
<link rel="icon" href="data:,"><style>${css}</style></head><body><canvas id="view" tabindex="0" aria-label="ゲーム画面"></canvas><div id="ui"></div>
<!-- three.js (MIT) https://threejs.org/ -->
<script>${js}</script></body></html>`;
await mkdir(R + 'dist', { recursive: true }); await writeFile(R + 'dist/barbarian3d.html', html); console.log(`dist/barbarian3d.html ${(html.length / 1024).toFixed(0)} KB`);
