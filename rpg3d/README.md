# 魂喰らいの蛮族（3D版）

月に一度開く迷宮の第一〜第三階層と街を遊べる、リアルタイムの3DアクションRPGです。既存の2D試作（リポジトリ直下）には手を加えていません。

## 遊ぶ

`dist/barbarian3d.html` をダウンロードしてブラウザで開くだけです。インストールも通信も不要です。

| 操作 | PC | スマホ |
|---|---|---|
| 移動／視点 | WASD／マウス | 左側／右側をなぞる |
| 攻撃・回避・技 | 左クリック・Space・1〜4 | ボタン |
| 調べる／自由に話す・動作 | E／T | ボタン |
| 注目・納刀・雄叫び | Q・F・R | ボタン |
| 視点の種類（三人称・見下ろし・肩越し） | V | 視点ボタン |

## 開発

```bash
npm install
npm start            # http://localhost:5173/ （?debug=1 で計測表示）
npm test             # 仕様・AI・反応・負荷
npm run playtest     # 性格の違う6種のボットが通しで遊ぶ
npm run e2e          # 実ブラウザでの通し試験（要 playwright）
npm run build        # dist/barbarian3d.html を作る
```

## 構成

| 場所 | 役割 | 依存 |
|---|---|---|
| `src/core` | ゲームの規則と進行（画面なしで動く） | なし |
| `src/ai` | 知覚・感情・記憶・判断・検証・実行 | core |
| `src/data` | 魔物24種・人物・地図 | なし |
| `src/render` | 描画。視点は `cameras.js` に1クラス足せば増える | three.js |
| `src/input` | キー・マウス・タッチ・パッド → 共通の命令 | なし |
| `src/ui` | 画面表示とパネル | core を読む |
| `src/app.js` | 上の全部をつなぐ唯一の場所 | 全部 |

仕様の確定・仮置き・未決は [docs/SPEC.md](docs/SPEC.md)、AIの仕組みと接続方法は [docs/AI.md](docs/AI.md) にあります。

three.js（MIT）を `vendor/` に同梱しています。
