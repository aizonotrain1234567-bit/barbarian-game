# 岩の魔導士（呪文の試作・PC用）

やりたいことを言葉で唱えると、岩がその形になる。物語もレベルもない、具現化だけの試作。`rpg3d/`・`soul-eater/` とは独立。

- `src/spell.js` … 呪文の言語（13の動作）、上限と魔力、AIへの指示文、届いた行から発動する読み取り、最初の3呪文、AIなしの代役
- `src/world.js` … 岩の物理、敵、発動。描画・AIを知らない。AIは威力も魔力も決められない
- `src/view.js` `src/audio.js` `src/app.js` … 描画、音、操作と呪文帳
- `npm test` … 規則の試験　`npm run build` … `dist/index.html`
- `node tools/look.cjs <出力先> <場面>` … 画面の通し確認（AIの返事は録った文）
- `node tools/real-ai.mjs [sonnet|haiku] [show] [hard]` … **本物の生成AI**での解釈の確認（Claudeの利用枠を使う）

AIは claude.ai のページ内から、見ている人の利用枠で呼ぶ。単体で開いた時は、語句の一致だけの代役で動く。
