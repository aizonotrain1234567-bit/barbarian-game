// ゲーム全体の数値。SPEC は確定仕様（変更するなら仕様変更）、TUNING は仮置き（自由に調整してよい）。
// 一覧と根拠は docs/SPEC.md を参照。

export const SPEC = Object.freeze({
  FINAL_FLOORS: 100,
  IMPLEMENTED_FLOORS: 3,
  /** 階層閉鎖日 = 7 + 3 ×（階層 − 1） */
  closeDay: (floor) => 7 + 3 * (floor - 1),
  GRADES: 9,
  /** 初回撃破EXP = 等級（ボスは +3） */
  speciesExp: (grade, boss) => grade + (boss ? 3 : 0),
  PORTAL_FIRST_OPEN_EXP: 1,
  RESPAWN_HOURS: 24,
  /** 次レベルに必要なEXP = 10 × 2^(現在レベル − 1) */
  expToNext: (level) => 10 * 2 ** (level - 1),
  /** 魂の保有上限 = レベル */
  soulCap: (level) => level,
});

export const TUNING = {
  DAY_SECONDS: 360,          // ゲーム内1日 = 実時間6分
  MONTH_DAYS: 30,
  MILESTONE: 5,              // 節目の間隔。第1・6・11…階層に一度着けば、翌月からそこで始められる（8以下にすること。9階層目は31日目で月に収まらない）
  CONTRIB_THRESHOLD: 0.2,    // 総貢献度の20%以上でEXP・魂の判定対象
  CONTRIB_HEAL: 0.5,
  CONTRIB_TANK: 0.35,
  SOUL_BASE: 0.005,          // 初回 0.5%
  SOUL_PER_KILL: 0.003,      // 同種討伐1体ごとに +0.3%
  SOUL_CAP: 0.05,
  SOUL_BOSS_MULT: 5,
  SOUL_PENDING_HOURS: 24,    // 上限超過の魂が消えるまで
  SEALS_PER_FLOOR: 3,
  SEAL_CHANNEL: 2.5,
  PORTAL_CHANNEL: 6,
  DEATH_GOLD_LOSS: 0.3,
  DEATH_HOURS: 4,
  BOSS_WOUND: 0.5,   // 倒れて挑み直すとき、ボスに与えた傷のうち残る割合
  LEARN_STEP: 0.1,   // 見切り：倒された相手の種から受けるダメージが1回ごとに減る
  LEARN_MAX: 5,      // 〃 最大回数（−50%）。その種を倒すと0に戻る
  COMPANION_CAP: 2,
  PLAYER: {
    hp: 110, atk: 14, def: 4, spd: 6.4, crit: 0.06,
    hpPerLv: 26, atkPerLv: 3.5, defPerLv: 2,
    stamina: 100, staminaRegen: 26, dodgeCost: 24,
    attackInterval: 0.42, reach: 3.0, arc: Math.PI * 0.75,
  },
  AI: {
    TIMEOUT_MS: 2500, MAX_CONCURRENT: 2, PER_MINUTE: 30, ACTOR_COOLDOWN: 3.5,
    MAX_PER_TICK: 2, QUEUE_MAX: 12, BREAKER_FAILS: 3, BREAKER_SECONDS: 30,
    STALE_SECONDS: 4, PLAN_MAX_SECONDS: 45,
  },
};

export const HOUR = () => TUNING.DAY_SECONDS / 24;
export const CELL = 2;          // 1マス = 2m
export const STEP = 1 / 30;     // 物理刻み
