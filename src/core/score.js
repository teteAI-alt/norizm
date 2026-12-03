// スコア計算。配点と倍率は config.js の score にある。
import { CONFIG } from '../config.js';

/** コンボ数に応じた倍率。10コンボごとに +0.1、最大 2.0。 */
export function comboMultiplier(combo, cfg = CONFIG.score) {
  const steps = Math.floor(Math.max(0, combo) / cfg.comboPerStep);
  return Math.min(cfg.maxMultiplier, 1 + steps * cfg.multiplierPerStep);
}

/**
 * 命中1回の得点。combo はその命中を含めたコンボ数。MISS（や不明な判定）は0点。
 */
export function pointsFor(judgement, combo, cfg = CONFIG.score) {
  const base = cfg.points[judgement];
  if (!base) return 0;
  return Math.round(base * comboMultiplier(combo, cfg));
}
