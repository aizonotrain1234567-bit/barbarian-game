# 蛮族（新規版）

「喰えば、見える。」— 喰った魔物の感覚で、同じ場所が別の世界になる3DアクションRPG。既存の `rpg3d/` とルートの試作には依存しない。

- `spec/world.mjs` `spec/floors.mjs` … 仕様の原本
- `node spec/check.mjs` … 矛盾・抜け・数字の検査
- `node spec/build.mjs` … 読むためのページ `dist/spec.html` を作る

実装はまだない。順番は、土台 → 第一階層 → 人が触って確認 → 軽いAIの試験 → 第二〜第十階層。
