// タイミング補正の算出。一定のクリックに合わせてタップした時刻から、ずれの平均を求める。
// 描画・音には依存しない。時刻はすべて同じ時計（オーディオの時計）の秒。
import { CONFIG } from '../config.js';

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const clampOffset = (ms, c = CONFIG.calibration) => Math.min(c.maxMs, Math.max(c.minMs, Math.round(ms)));

/**
 * @param taps    タップした時刻（秒）
 * @param clicks  測るクリックの時刻（秒）
 * @returns {{offsetMs:number, used:number, spreadMs:number}|null}
 *   offsetMs: 正ならタップが遅れている（＝その分だけ判定時にタップ時刻を早める）。使えるタップが足りなければ null。
 */
export function estimateOffset(taps, clicks, c = CONFIG.calibration) {
  // 各タップを最も近いクリックに結びつける。1つのクリックには最も近い1タップだけ（連打で偏らない）。
  const best = new Map(); // clickIndex -> deltaMs
  for (const t of taps) {
    let idx = -1;
    let dist = Infinity;
    for (let i = 0; i < clicks.length; i++) {
      const d = Math.abs(t - clicks[i]);
      if (d < dist) {
        dist = d;
        idx = i;
      }
    }
    if (idx < 0 || dist * 1000 > c.pairWindowMs) continue;
    const deltaMs = (t - clicks[idx]) * 1000;
    if (!best.has(idx) || Math.abs(deltaMs) < Math.abs(best.get(idx))) best.set(idx, deltaMs);
  }
  const deltas = [...best.values()];
  if (deltas.length < c.minTaps) return null;
  const med = median(deltas);
  const kept = deltas.filter((d) => Math.abs(d - med) <= c.outlierMs);
  if (kept.length < c.minTaps) return null;
  const mean = kept.reduce((a, b) => a + b, 0) / kept.length;
  const spread = Math.sqrt(kept.reduce((a, b) => a + (b - mean) ** 2, 0) / kept.length);
  return { offsetMs: clampOffset(mean, c), used: kept.length, spreadMs: Math.round(spread) };
}
