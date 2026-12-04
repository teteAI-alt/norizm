// 曲の時刻から、いま何拍目のどこかを求める（拍に合わせた演出用）。描画に依存しない。

/**
 * @returns {{bar:number, beat:number, phase:number}|null}
 *   beat は小節内の拍(0始まり)、phase は拍の中の位置 0..1。曲の外なら null。
 */
export function beatPhase(song, t, beatsPerBar = 4) {
  const bars = song.bars;
  if (t < 0 || t >= song.duration) return null;
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bars[mid].start <= t) lo = mid;
    else hi = mid - 1;
  }
  const b = bars[lo];
  const pos = (t - b.start) / b.beatDur;
  const beat = Math.min(beatsPerBar - 1, Math.floor(pos));
  return { bar: lo, beat, phase: pos - beat };
}

/** 拍に合わせた明るさの揺れ 0..1。拍の頭が最大で、すぐ減衰する。小節の頭は少し強い。 */
export function beatPulse(bp) {
  if (!bp) return 0;
  return (1 - bp.phase) ** 3 * (bp.beat === 0 ? 1 : 0.65);
}
