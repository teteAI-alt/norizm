// 「公平な譜面」の条件を検査する。生成のあとにテストから使う（実行時は呼ばない）。
import { CONFIG } from '../config.js';

/** 違反の説明の配列を返す。空なら公平。 */
export function validateSong(song, cfg = CONFIG) {
  const v = [];
  const { notes, bars } = song;
  const rings = song.rings ?? 1;
  const minGap = cfg.chart.minGapMs / 1000;

  if (notes.length === 0) v.push('光がない');

  // 同じ時刻の光（左右同時）は1つの「瞬間」として数える
  const moments = [];
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    // 十分な見える時間: 出現時刻が曲の開始以降（開始前に出現しない）
    if (n.time - cfg.timing.approachSec < 0) v.push(`光#${i}: 出現が曲の開始より前`);
    if (n.time > song.duration) v.push(`光#${i}: 曲の外`);
    if (!song.key.scalePcs.includes(n.midi % 12)) v.push(`光#${i}: 音階の外の音`);
    if (!Number.isInteger(n.lane) || n.lane < 0 || n.lane >= rings) v.push(`光#${i}: リング ${n.lane} が範囲外`);
    if (i > 0 && n.time < notes[i - 1].time) v.push(`光#${i}: 時刻が昇順でない`);
    const last = moments[moments.length - 1];
    if (last && last.time === n.time) {
      if (last.lanes.includes(n.lane)) v.push(`光#${i}: 同じ時刻・同じリングに2つ`);
      last.lanes.push(n.lane);
      last.bar = n.bar;
    } else {
      moments.push({ time: n.time, bar: n.bar, lanes: [n.lane] });
    }
  }
  for (let i = 1; i < moments.length; i++) {
    const gap = moments[i].time - moments[i - 1].time;
    if (gap < minGap - 1e-9) v.push(`瞬間#${i}: 間隔 ${(gap * 1000).toFixed(1)}ms < 最低 ${cfg.chart.minGapMs}ms`);
  }
  // 左右同時は、片手で叩けるよう1小節に最大1回
  const twinsPerBar = new Map();
  for (const m of moments) if (m.lanes.length > 1) twinsPerBar.set(m.bar, (twinsPerBar.get(m.bar) || 0) + 1);
  for (const [bar, c] of twinsPerBar) if (c > 1) v.push(`小節${bar}: 左右同時が ${c} 回`);
  // 序盤は左リングだけ
  if (rings === 2) {
    for (const n of notes) {
      const progress = bars[n.bar].playIndex / (cfg.song.bars - 1);
      if (progress < cfg.rings.introProgress && n.lane !== 0) v.push(`光#${n.id}: 序盤に右リング`);
    }
  }

  // テンポの急変・密度の急上昇（同時の光は1つと数える）
  const counts = new Map();
  for (const m of moments) counts.set(m.bar, (counts.get(m.bar) || 0) + 1);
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
