// 「公平な譜面」の条件を検査する。生成のあとにテストから使う（実行時は呼ばない）。
import { CONFIG } from '../config.js';

/** 違反の説明の配列を返す。空なら公平。 */
export function validateSong(song, cfg = CONFIG) {
  const v = [];
  const { notes, bars } = song;
  const minGap = cfg.chart.minGapMs / 1000;

  if (notes.length === 0) v.push('光がない');

  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    // 十分な見える時間: 出現時刻が曲の開始以降（開始前に出現しない）
    if (n.time - cfg.timing.approachSec < 0) v.push(`光#${i}: 出現が曲の開始より前`);
    if (n.time > song.duration) v.push(`光#${i}: 曲の外`);
    if (!song.key.scalePcs.includes(n.midi % 12)) v.push(`光#${i}: 音階の外の音`);
    if (i > 0) {
      const gap = n.time - notes[i - 1].time;
      if (gap <= 0) v.push(`光#${i}: 時刻が昇順でない`);
      else if (gap < minGap - 1e-9) v.push(`光#${i}: 間隔 ${(gap * 1000).toFixed(1)}ms < 最低 ${cfg.chart.minGapMs}ms`);
    }
  }

  // テンポの急変・密度の急上昇
  const counts = new Map();
  for (const n of notes) counts.set(n.bar, (counts.get(n.bar) || 0) + 1);
  let prevCount = cfg.song.beatsPerBar;
  let prevTier = -1;
  for (let i = 1; i < bars.length; i++) {
    const step = Math.abs(bars[i].bpm - bars[i - 1].bpm);
    if (step > cfg.chart.maxTempoStepPerBar) v.push(`小節${i}: テンポ変化 ${step} > ${cfg.chart.maxTempoStepPerBar}`);
  }
  for (const bar of bars) {
    if (bar.playIndex < 0) continue;
    const c = counts.get(bar.index) || 0;
    if (c - prevCount > cfg.chart.maxDensityIncrease) v.push(`小節${bar.index}: 光が ${prevCount}→${c} に急増`);
    prevCount = c;
    if (bar.tier < prevTier) v.push(`小節${bar.index}: 段階が下がった`);
    prevTier = bar.tier;
  }
  return v;
}
