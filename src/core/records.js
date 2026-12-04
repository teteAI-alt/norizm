// 保存データの形・検証・最高記録の更新。保存先（localStorage等）には依存しない。
import { CONFIG } from '../config.js';

export function defaultSave() {
  return {
    bestScore: 0, // 1リング
    bestCombo: 0,
    bestScore2: 0, // 2リング
    bestCombo2: 0,
    rings: 1, // 選んでいるモード（1 または 2）
    calibrationMs: CONFIG.calibration.defaultMs,
    audioEnabled: true,
  };
}

const num = (v, fallback, min = -Infinity, max = Infinity) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

/** 壊れた・古い・改ざんされた保存データから、安全な保存データを作る。 */
export function sanitizeSave(raw) {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const c = CONFIG.calibration;
  return {
    bestScore: Math.floor(num(raw.bestScore, d.bestScore, 0)),
    bestCombo: Math.floor(num(raw.bestCombo, d.bestCombo, 0)),
    bestScore2: Math.floor(num(raw.bestScore2, d.bestScore2, 0)),
    bestCombo2: Math.floor(num(raw.bestCombo2, d.bestCombo2, 0)),
    rings: raw.rings === 2 ? 2 : 1,
    calibrationMs: num(raw.calibrationMs, d.calibrationMs, c.minMs, c.maxMs),
    audioEnabled: typeof raw.audioEnabled === 'boolean' ? raw.audioEnabled : d.audioEnabled,
  };
}

/** モードごとの最高記録のキー */
export const bestKeys = (rings) => (rings === 2 ? ['bestScore2', 'bestCombo2'] : ['bestScore', 'bestCombo']);

/**
 * 1プレイの結果を、そのモード(rings)の最高記録に反映する。
 * @returns {{save:object, newBest:boolean}} newBest はスコアの最高記録を更新したとき true
 */
export function applyResult(save, result, rings = 1) {
  const [scoreKey, comboKey] = bestKeys(rings);
  const score = Math.max(0, Math.floor(result.score));
  const combo = Math.max(0, Math.floor(result.maxCombo));
  return {
    newBest: score > save[scoreKey],
    save: {
      ...save,
      [scoreKey]: Math.max(save[scoreKey], score),
      [comboKey]: Math.max(save[comboKey], combo),
    },
  };
}
