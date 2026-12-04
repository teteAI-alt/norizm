// 難易度の曲線。曲の進行度(0..1)から、テンポ・段階・リズムの変化量を決める。
// 数値は config.js にあり、ここは形（曲線）だけを持つ。
import { CONFIG } from '../config.js';

/** 本編の小節番号(0始まり)から進行度 0..1 */
export function progressOf(playIndex, playBars) {
  if (playBars <= 1) return 0;
  return Math.min(1, Math.max(0, playIndex / (playBars - 1)));
}

/** テンポ。ゆっくり始まり、直線的に速くなる（小節ごとの変化は小さい整数BPM）。 */
export function tempoAt(progress, bpmStart, bpmEnd) {
  return Math.round(bpmStart + (bpmEnd - bpmStart) * progress);
}

/** 密度の段階 0..3（0:4分 1:8分 2:3連符 3:裏拍）。進行度が上がると段階だけが上がり、戻らない。 */
export function tierAt(progress, tierStarts = CONFIG.chart.tierStarts) {
  let tier = 0;
  for (let i = 0; i < tierStarts.length; i++) if (progress >= tierStarts[i]) tier = i;
  return tier;
}

/** リズムに変化をつける確率。序盤は0（規則正しい）、中盤から増える。 */
export function variationAt(progress, c = CONFIG.chart) {
  if (progress <= c.variationFrom) return 0;
  const x = Math.min(1, (progress - c.variationFrom) / (c.variationTo - c.variationFrom));
  return x * c.variationMax;
}
