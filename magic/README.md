# 言霊の野

やりたいことを声か文字で唱えると、岩と水がその形になる、PC用の3Dオープンワールド。困りごとが10個、野の端の詠み石が6つあり、解き方は決めていない。

- 遊ぶ：`dist/index.html` をブラウザで開く（AIと声は claude.ai のアーティファクトとして開いた時だけつながる。つながらない時は、決まった言葉だけ分かる代役が動く）
- 作る：`npm i && node tools/build.mjs`
- 確かめる：`node --test tests/*.test.mjs`（規則。`SHARD=1/4` のように分けると同時に走らせられる）、`node tools/look.cjs <出力先> <場面>`（画面）、`node tools/real-ai.mjs problem|retry|heard|fix|play|chatter`（本物のAI。利用枠を使う）
- 人やAIに試遊してもらう：`node tools/play.cjs serve <部屋>` で開き、`node tools/play.cjs <部屋> start "hold w 3" "voice 橋を作れ"` のように操作する。写真と画面の文字が返る（詠唱に本物のAIを使う）

| ファイル | 役目 |
|---|---|
| `src/land.js` | 大地の高さと、その上を流れる浅い水 |
| `src/world.js` | 物理・戦い・呪文の実行。描画を知らない |
| `src/quests.js` | 困りごと。使った呪文は見ず「世界がどうなれば解決か」だけを書く |
| `src/spell.js` | 呪文の言語と、AIへの説明文。強さの上限と魔力はここで決め、AIには決めさせない |
| `src/expr.js` | AIが書いた動きの式を安全に計算する（JavaScriptとしては実行しない） |
| `src/view.js` `src/app.js` `src/audio.js` | 描画・操作と画面・音 |

新しい力を足す時は、`spell.js` の `DO` に動詞を1つ、`world.js` の `exec2` にその働きを1つ書き、AIへの説明文に1行足す。
