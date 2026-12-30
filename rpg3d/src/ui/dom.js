// 文字は必ず textContent で入れる（AIや入力の文字列がHTMLとして解釈されないように）
export function h(tag, o = {}, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(o)) { if (v == null || v === false) continue; if (k === 'text') e.textContent = v; else if (k === 'style') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b); else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c); return e;
}
export const set = (e, v) => { if (e._t !== v) { e._t = v; e.textContent = v; } };
export const bar = (e, k) => { const v = Math.round(Math.max(0, Math.min(1, k)) * 200) / 2; if (e._w !== v) { e._w = v; e.style.transform = `scaleX(${v / 100})`; } };
export const cls = (e, c, on) => { const k = '_c' + c; if (e[k] !== !!on) { e[k] = !!on; e.classList.toggle(c, !!on); } };
export const hex = (c) => '#' + c.toString(16).padStart(6, '0');
/** 迷宮内の残り時間を「日・時間」と実時間で */
export const pct = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 1000) / 10)}%`;
