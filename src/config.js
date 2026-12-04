// 調整用の数値はすべてここ。プレイテストで触るのはこのファイルだけにする。
// （時間は特記がなければ秒。ミリ秒のものは名前に Ms が付く）

function deepFreeze(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export const CONFIG = deepFreeze({
  // --- 判定（タップ時刻と光の時刻のずれ。境界は含む＝40.0msちょうどはPERFECT）
  judge: {
    perfectMs: 40,
    greatMs: 80,
    goodMs: 120,
    sweepGraceMs: 30, // 見逃し(MISS)確定を、窓が閉じてからさらにこれだけ待つ（入力イベントの遅延対策）
    boundaryEpsMs: 0.001, // 浮動小数の誤差で境目がぶれないための許容
  },

  // --- スコア
  score: {
    points: { PERFECT: 100, GREAT: 50, GOOD: 20 },
    comboPerStep: 10, // コンボがこの数増えるごとに倍率が上がる
    multiplierPerStep: 0.1,
    maxMultiplier: 2.0,
  },

  life: { maxMiss: 3 }, // MISSがこの回数たまるとゲームオーバー

  // --- 時間まわり
  timing: {
    approachSec: 1.4, // 光が見え始めてからリングに届くまで（全テンポ共通＝十分見える時間）
    startDelaySec: 0.25, // PLAY後、曲が始まるまでの余裕
    endMarginSec: 0.8, // 曲の最後のあと、クリア扱いにするまでの余裕
    retryLockMs: 500, // ゲームオーバー直後にリトライ入力を受け付けない時間
    resumeCountdownSec: 3, // タブ復帰後のカウント
    inputMaxAgeMs: 250, // タップイベントの時刻をさかのぼって補正する上限
  },

  // --- 曲の骨格
  song: {
    bars: 56, // 本編の小節数（カウントインは含まない）
    countInBars: 1,
    beatsPerBar: 4,
    ticksPerBeat: 12, // 1拍=12分割（4分・8分・3連符・16分を同じ目盛りで扱える）
    bpmStart: [96, 106], // 曲頭のテンポ（種ごとにこの範囲から選ぶ）
    bpmEnd: [150, 160], // 曲終盤のテンポ
  },

  // --- 譜面と難易度
  chart: {
    minGapMs: 150, // 光と光の最低間隔（これより近い連続は作らない）
    maxDensityIncrease: 3, // 前の小節より1小節で増やせる光の数の上限（密度の急上昇を防ぐ）
    maxTempoStepPerBar: 2, // 1小節あたりのテンポ変化の上限(BPM)
    // 難易度の段階が始まる曲の進行度(0..1)。順に 4分 → 8分 → 3連符 → 裏拍
    tierStarts: [0, 0.18, 0.42, 0.65],
    variationFrom: 0.3, // この進行度からリズムに変化をつけ始める
    variationTo: 0.7, // この進行度で変化の確率が最大になる
    variationMax: 0.6, // 変化の確率の最大値
  },

  // --- 2リングモード（リングの中をタップ。左リング=低い音、右リング=高い音）
  rings: {
    hitScale: 1.5, // リングの半径のこの倍まで、そのリングのタップとして受け付ける（指のずれに寛容）
    introProgress: 0.12, // この進行度までは左リングだけ（序盤は片手で慣れる）
    maxRun: 4, // 同じリングが続く最大の回数（必ず両手を使う）
    twinFrom: 0.55, // この進行度から、小節の頭に左右同時の光が出る
    twinChance: 0.5, // 対象の小節のうち、同時の光を出す割合
    keys: ['KeyF', 'KeyJ'], // PCのキー（左リング、右リング）
  },

  // --- スコアで解放するリングの演出（見た目だけ。判定のリングは常に一番内側の太い輪）
  unlocks: {
    ringScores: [5000, 15000, 30000], // 最高スコア（1リング・2リングの高い方）がこれを超えるごとに、細いリングが1本ずつ増える
    ringStep: 0.11, // 追加リングの間隔（判定リングの半径に対する割合）
  },

  // --- 盛り上がり（STEP 3）。エネルギーは命中で増え、MISSで減る。しきい値を超えた楽器の層が鳴る。
  energy: {
    gain: { PERFECT: 1, GREAT: 0.7, GOOD: 0.4 },
    missLoss: 14, // MISSで減る量（満タン付近なら層が1つ抜ける程度）
    max: 40,
    // 層の追加順としきい値（drums=キック・ハットは常に鳴る）
    layers: [
      { id: 'snare', at: 3 },
      { id: 'bass', at: 8 },
      { id: 'chord', at: 16 },
      { id: 'arp', at: 28 }, // 高音のメロディ
    ],
    layerFadeSec: 0.12,
  },

  // --- 演出（STEP 3）。強い点滅は避ける（光に敏感な人への配慮）。
  fx: {
    milestones: [10, 25, 50, 100], // コンボの節目
    beatGlow: 0.35, // 拍に合わせたリング・背景の明るさの揺れ（0..1）
    particlesPerfect: 14,
    rippleMs: 450,
    milestoneMs: 900,
    maxParticles: 120,
  },

  // --- 音（ミックス）
  audio: {
    masterGain: 0.8,
    songFadeSec: 0.35,
  },

  // --- タイミング補正（スマートフォンやワイヤレスイヤホンの遅れを打ち消す）
  calibration: {
    defaultMs: 0, // 正の値＝音や表示が遅れて届く分だけ、タップ時刻を早める
    minMs: -300,
    maxMs: 300,
    stepMs: 5, // 手動調整の1回ぶん
    intervalSec: 0.6, // 補正用のクリックの間隔
    leadClicks: 4, // 慣れるための、測らない最初のクリック数
    tapClicks: 12, // 測るクリック数
    minTaps: 6, // これ未満しか使えなければやり直し
    pairWindowMs: 250, // クリックの前後これ以内のタップだけを、そのクリックへのタップとみなす
    outlierMs: 100, // 中央値からこれ以上外れたタップは除く
  },

  // --- 保存
  storage: { key: 'norizm.save.v1' },
});
