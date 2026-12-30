export const STAT = { hp: 'HP', atk: '攻撃', def: '防御', spd: '速度', crit: '会心', leech: '吸血', cdr: '再使用短縮', regen: '自然回復', gold: '獲得金', hpPct: '最大HP', critDmg: '会心威力', basic: '通常攻撃', skill: 'スキル威力', dot: '継続ダメージ', allyAtk: '仲間・召喚の攻撃', dodge: '回避の軽さ' };
const P = new Set(['crit', 'leech', 'cdr', 'regen', 'gold', 'hpPct', 'critDmg', 'basic', 'skill', 'dot', 'allyAtk', 'dodge']);
const f = (v) => String(Math.round(v * 10) / 10);
export const statText = (k, v, all) => `${STAT[k] ?? k} +${P.has(k) || all ? f(v * 100) + '%' : f(v)}`;
export const statsText = (o, all) => Object.entries(o).map(([k, v]) => statText(k, v, all)).join('　');
export const ACT = { attack: '攻撃', pursue: '追跡', flee: '逃走', hide: '隠れる', surrender: '降伏', call: '仲間を呼ぶ', ally: '共闘', protect: '庇う', truce: '停戦', leave: '立ち去る', give: '渡す', demand: '要求', take: '拾う', heal: '治療', threaten: '威嚇', observe: '様子見', lead: '案内', talk: '会話', wait: '待機', trade: '商売', betray: '裏切り', none: '静観' };
export const GRADE = (s) => `${s.grade}等級${s.boss ? '・王' : ''}`;
