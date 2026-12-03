// 曲と譜面の生成。乱数の種だけから決まる（同じ種なら必ず同じ結果）。外部通信なし。
//
// 流れ: 調・コード進行・テンポ → 小節ごとのテンポと難易度の段階 → リズム(光の位置)
//       → 最低間隔で間引く → 密度の急上昇を抑える → 光にメロディの音をつける
//       → 伴奏（ドラム・ベース・コード）を作る
//
// 光(note)は「プレイヤーが鳴らすメロディの1音」。タップが成功するとその音が鳴る。
import { CONFIG } from '../config.js';
import { createRng, normalizeSeed } from './rng.js';
import { progressOf, tempoAt, tierAt, variationAt } from './difficulty.js';
import { SCALES, PROGRESSIONS, BEAT_PATTERNS, chordPitchClasses, tickStrength } from './music.js';

const LEAD_LOW = 60;
const LEAD_HIGH = 84;
const GAP_EPS = 1e-9;

function pickPattern(rng, tier) {
  const pool = BEAT_PATTERNS.filter((p) => p.tier <= tier && tier <= p.until);
  // その段階で新しく加わった型を少し出やすくする
  return rng.weighted(pool, (p) => p.weight * (p.tier === tier ? 2 : 1));
}

/** 最低間隔を守るよう間引く。近すぎる組は、強い拍の方を残す（同じ強さなら先に来た方）。 */
export function enforceMinGap(onsets, minGapSec) {
  const out = [];
  for (const o of onsets) {
    let i = out.length;
    while (i > 0 && o.time - out[i - 1].time < minGapSec - GAP_EPS) i--;
    const conflicts = out.slice(i);
    if (conflicts.every((c) => c.strength < o.strength)) {
      out.length = i;
      out.push(o);
    }
  }
  return out;
}

/** 小節ごとに、前の小節より増やせる数に収める（弱い拍の光から消す）。 */
function limitDensity(onsets, firstBar, lastBar, startCount, maxIncrease) {
  const result = [];
  let prev = startCount;
  for (let bar = firstBar; bar <= lastBar; bar++) {
    const list = onsets.filter((o) => o.bar === bar);
    const cap = prev + maxIncrease;
    while (list.length > cap) {
      let weakest = 0;
      for (let i = 1; i < list.length; i++) {
        if (list[i].strength <= list[weakest].strength) weakest = i; // 同じ強さなら後ろを消す
      }
      list.splice(weakest, 1);
    }
    prev = list.length;
    result.push(...list);
  }
  return result;
}

/**
 * @param seedInput 乱数の種
 * @param cfg 設定
 * @param opts.rings 1 または 2。2のとき、光に lane(0=左,1=右) が付き、終盤は左右同時の光も出る。
 */
export function generateSong(seedInput, cfg = CONFIG, { rings = 1 } = {}) {
  const seed = normalizeSeed(seedInput);
  const S = cfg.song;
  const C = cfg.chart;
  const rngKey = createRng(seed, 'key');
  const rngRhythm = createRng(seed, 'rhythm');
  const rngMelody = createRng(seed, 'melody');
  const rngBack = createRng(seed, 'backing');

  // --- 調・コード進行・テンポ
  const mode = rngKey.pick(['major', 'minor']);
  const keyRoot = rngKey.int(0, 11);
  const scalePcs = SCALES[mode].map((s) => (keyRoot + s) % 12);
  const progression = rngKey.pick(PROGRESSIONS[mode]);
  const bpmStart = rngKey.int(S.bpmStart[0], S.bpmStart[1]);
  const bpmEnd = rngKey.int(S.bpmEnd[0], S.bpmEnd[1]);

  // --- 小節ごとのテンポと段階
  const totalBars = S.countInBars + S.bars;
  const bars = [];
  let t = 0;
  for (let i = 0; i < totalBars; i++) {
    const playIndex = i - S.countInBars;
    const progress = progressOf(playIndex, S.bars);
    const bpm = playIndex < 0 ? bpmStart : tempoAt(progress, bpmStart, bpmEnd);
    const beatDur = 60 / bpm;
    bars.push({
      index: i,
      playIndex,
      start: t,
      bpm,
      beatDur,
      tickDur: beatDur / S.ticksPerBeat,
      tier: playIndex < 0 ? -1 : tierAt(progress, C.tierStarts),
      variation: playIndex < 0 ? 0 : variationAt(progress, C),
      chordIndex: Math.max(0, playIndex) % progression.length,
    });
    t += beatDur * S.beatsPerBar;
  }
  const duration = t;
  const playStart = bars[S.countInBars].start;

  // --- リズム（光の位置）。段階ごとに「型の並び(motif)」を決め、中盤から少しずつ崩す。
  const motifs = new Map();
  const motifOf = (tier) => {
    if (!motifs.has(tier)) {
      motifs.set(tier, Array.from({ length: S.beatsPerBar }, () => pickPattern(rngRhythm, tier)));
    }
    return motifs.get(tier);
  };
  let onsets = [];
  for (const bar of bars) {
    if (bar.playIndex < 0) continue;
    const motif = motifOf(bar.tier);
    for (let beat = 0; beat < S.beatsPerBar; beat++) {
      let pattern = motif[beat];
      if (beat > 0 && bar.variation > 0 && rngRhythm.chance(bar.variation * 0.5)) {
        pattern = pickPattern(rngRhythm, bar.tier);
      }
      for (const tk of pattern.ticks) {
        const tickInBar = beat * S.ticksPerBeat + tk;
        onsets.push({
          bar: bar.index,
          tick: tickInBar,
          time: bar.start + tickInBar * bar.tickDur,
          strength: tickStrength(tickInBar, S.ticksPerBeat),
        });
      }
    }
  }
  onsets = enforceMinGap(onsets, C.minGapMs / 1000);
  onsets = limitDensity(onsets, S.countInBars, totalBars - 1, S.beatsPerBar, C.maxDensityIncrease);

  // --- メロディ（光1つにつき1音）。強拍ではコードの構成音、それ以外は音階の上を少しずつ動く。
  const pool = [];
  for (let m = LEAD_LOW; m <= LEAD_HIGH; m++) if (scalePcs.includes(m % 12)) pool.push(m);
  let pos = Math.max(0, pool.findIndex((m) => m % 12 === keyRoot && m >= 65)); // 主音の近くから
  const R = cfg.rings;
  // 2リングの振り分け: 直前の数音の平均より高ければ右、低ければ左（音の動きに沿う）。
  // 同じリングが maxRun 回続いたら必ず切り替える。序盤(introProgress)までは左だけ。
  const recent = [];
  let prevLane = 0;
  let run = 0;
  const rngTwin = createRng(seed, 'twin');
  const base = onsets.map((o) => {
    const chordPcs = chordPitchClasses(keyRoot, progression[bars[o.bar].chordIndex]);
    if (o.strength >= 3) {
      const near = pool
        .map((m, i) => ({ i, d: Math.abs(i - pos) }))
        .filter((c) => chordPcs.includes(pool[c.i] % 12))
        .sort((a, b) => a.d - b.d || a.i - b.i)
        .slice(0, 2);
      if (near.length) pos = rngMelody.pick(near).i;
    } else {
      const step = rngMelody.weighted([-2, -1, 0, 1, 2], (s) => (s === 0 ? 1 : Math.abs(s) === 1 ? 3 : 1));
      pos = Math.min(pool.length - 1, Math.max(0, pos + step));
    }
    const midi = pool[pos];
    const progress = progressOf(bars[o.bar].playIndex, S.bars);
    let lane = 0;
    if (rings === 2 && progress >= R.introProgress) {
      const mean = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : pos;
      lane = pos > mean ? 1 : pos < mean ? 0 : 1 - prevLane;
      if (lane === prevLane && run >= R.maxRun) lane = 1 - lane;
    }
    run = lane === prevLane ? run + 1 : 1;
    prevLane = lane;
    recent.push(pos);
    if (recent.length > 4) recent.shift();
    return { time: o.time, midi, voice: 'lead', lane, bar: o.bar, tick: o.tick, chordPcs };
  });
  // 2リング: 終盤は、小節の頭に左右同時の光（もう1音）を足すことがある（1小節に最大1回）
  const twins = [];
  if (rings === 2) {
    for (const n of base) {
      if (n.tick !== 0) continue;
      if (progressOf(bars[n.bar].playIndex, S.bars) < R.twinFrom) continue;
      if (!rngTwin.chance(R.twinChance)) continue;
      const cand = pool
        .filter((m) => n.chordPcs.includes(m % 12) && (n.lane === 0 ? m > n.midi : m < n.midi))
        .sort((a, b) => Math.abs(a - n.midi) - Math.abs(b - n.midi) || a - b);
      if (cand.length) twins.push({ ...n, midi: cand[0], lane: 1 - n.lane });
    }
  }
  const notes = [...base, ...twins]
    .sort((a, b) => a.time - b.time || a.lane - b.lane)
    .map(({ chordPcs, ...n }, id) => ({ id, ...n }));

  // --- 伴奏（常に鳴る土台。層が増える演出はSTEP 3）
  const backing = [];
  for (const bar of bars) {
    const chord = progression[bar.chordIndex];
    const pcs = chordPitchClasses(keyRoot, chord);
    const at = (beat) => bar.start + beat * bar.beatDur;
    if (bar.playIndex < 0) {
      for (let b = 0; b < S.beatsPerBar; b++) {
        backing.push({ time: at(b), kind: 'kick', layer: 'drums', vel: 0.7 });
        backing.push({ time: at(b + 0.5), kind: 'hat', layer: 'drums', vel: 0.5 });
      }
      continue;
    }
    for (let b = 0; b < S.beatsPerBar; b++) {
      backing.push(
        b % 2 === 0
          ? { time: at(b), kind: 'kick', layer: 'drums', vel: 1 }
          : { time: at(b), kind: 'snare', layer: 'snare', vel: 1 },
      );
      backing.push({ time: at(b), kind: 'hat', layer: 'drums', vel: 0.5 });
      backing.push({ time: at(b + 0.5), kind: 'hat', layer: 'drums', vel: 0.8 });
    }
    const bassRoot = 36 + pcs[0];
    backing.push({ time: at(0), kind: 'bass', layer: 'bass', midi: bassRoot, dur: bar.beatDur * 1.8 });
    backing.push({
      time: at(2),
      kind: 'bass',
      layer: 'bass',
      midi: rngBack.chance(0.3) ? bassRoot + 7 : bassRoot,
      dur: bar.beatDur * 1.8,
    });
    const r = 48 + pcs[0];
    const third = r + (chord[1] === 'maj' ? 4 : 3);
    backing.push({
      time: at(0),
      kind: 'chord',
      layer: 'chord',
      midis: [r, third, r + 7],
      dur: bar.beatDur * S.beatsPerBar * 0.97,
    });
    // 高音のメロディの層: コードの構成音を8分音符で上昇・下降する（プレイヤーが叩く光とは別）
    const arpPool = [r + 24, third + 24, r + 31, third + 24];
    for (let k = 0; k < S.beatsPerBar * 2; k++) {
      backing.push({ time: at(k / 2), kind: 'arp', layer: 'arp', midi: arpPool[k % arpPool.length], dur: bar.beatDur * 0.4 });
    }
  }
  backing.sort((a, b) => a.time - b.time);

  return {
    seed,
    rings,
    key: { root: keyRoot, mode, scalePcs },
    progression,
    bpmStart,
    bpmEnd,
    bars,
    notes,
    backing,
    playStart,
    duration,
  };
}
