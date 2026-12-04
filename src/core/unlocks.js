// スコアで解放する要素（リングの演出）。見た目だけで、判定やゲームの難しさには影響しない。
import { CONFIG } from '../config.js';

/** 解放済みの最高スコア（1リング・2リングの高い方）。 */
export const unlockScore = (save) => Math.max(save.bestScore || 0, save.bestScore2 || 0);

/** 解放済みの追加リングの本数 0..しきい値の数。 */
export function unlockedRings(save, list = CONFIG.unlocks.ringScores) {
  const s = unlockScore(save);
  return list.filter((need) => s >= need).length;
}

/** 次に解放されるスコア。すべて解放済みなら null。 */
export function nextUnlock(save, list = CONFIG.unlocks.ringScores) {
  return list[unlockedRings(save, list)] ?? null;
}

/** 前後のセーブデータで、新しく解放された本数。 */
export const newlyUnlocked = (before, after) => unlockedRings(after) - unlockedRings(before);
