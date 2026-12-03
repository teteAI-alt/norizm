// 音階・コード進行・リズムの型。曲を作る材料（データ）だけを置く。

/** ペンタトニック（調の主音からの半音数）。どのコードの上でも外れにくい。 */
export const SCALES = {
  major: [0, 2, 4, 7, 9],
  minor: [0, 3, 5, 7, 10],
};

/** コード進行（1小節に1コード）。[主音からの半音数, 'maj'|'min'] */
export const PROGRESSIONS = {
  major: [
    [[0, 'maj'], [7, 'maj'], [9, 'min'], [5, 'maj']], // I V vi IV
    [[0, 'maj'], [9, 'min'], [5, 'maj'], [7, 'maj']], // I vi IV V
    [[9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj']], // vi IV I V
    [[0, 'maj'], [5, 'maj'], [9, 'min'], [7, 'maj']], // I IV vi V
  ],
  minor: [
    [[0, 'min'], [8, 'maj'], [3, 'maj'], [10, 'maj']], // i VI III VII
    [[0, 'min'], [10, 'maj'], [8, 'maj'], [10, 'maj']], // i VII VI VII
    [[0, 'min'], [5, 'min'], [10, 'maj'], [3, 'maj']], // i iv VII III
    [[0, 'min'], [3, 'maj'], [8, 'maj'], [10, 'maj']], // i III VI VII
  ],
};

/** コードの構成音（半音クラス 0..11）。keyRoot は調の主音(0..11)。 */
export function chordPitchClasses(keyRoot, [offset, quality]) {
  const root = (keyRoot + offset) % 12;
  return [root, (root + (quality === 'maj' ? 4 : 3)) % 12, (root + 7) % 12];
}

/**
 * 1拍（12目盛り）の中のリズムの型。tier は出現し始める難易度の段階、until は最後に出る段階。
 * 0:4分音符 1:8分音符 2:3連符 3:裏拍（拍の頭を休み、裏で入る）
 * 16分音符系の型は置かない: 最低間隔(150ms)より短くなり、必ず間引かれるため。
 * 3連符の型(1/3拍)も、約133BPMを超えると150msを切って間引かれる。段階2はその手前（進行度0.42〜0.65 ≒ 120〜131BPM）
 * に収まるので、3連符は段階2だけに置く。段階3は8分音符と裏拍で、テンポの速さが難しさを担う。
 */
export const BEAT_PATTERNS = [
  { id: 'quarter', ticks: [0], tier: 0, until: 2, weight: 3 },
  { id: 'eighths', ticks: [0, 6], tier: 1, until: 3, weight: 3 },
  { id: 'triplet', ticks: [0, 4, 8], tier: 2, until: 2, weight: 3 },
  { id: 'swing', ticks: [0, 8], tier: 2, until: 2, weight: 2 },
  { id: 'offbeat', ticks: [6], tier: 3, until: 3, weight: 1 },
];

/** 拍内の位置の強さ。間引くときに弱いものから消す。 */
export function tickStrength(tickInBar, ticksPerBeat) {
  if (tickInBar === 0) return 4;
  if (tickInBar % ticksPerBeat === 0) return 3;
  if (tickInBar % (ticksPerBeat / 2) === 0) return 2;
  return 1;
}
