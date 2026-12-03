import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { generateSong, enforceMinGap } from '../src/core/composer.js';
import { validateSong } from '../src/core/fairness.js';
import { createRng } from '../src/core/rng.js';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);

test('乱数: 同じ種なら同じ列、違う種なら違う列、用途名で独立', () => {
  const a = createRng(42);
  const b = createRng(42);
  const c = createRng(43);
  const d = createRng(42, 'x');
  const sa = Array.from({ length: 5 }, () => a.next());
  assert.deepEqual(sa, Array.from({ length: 5 }, () => b.next()));
  assert.notDeepEqual(sa, Array.from({ length: 5 }, () => c.next()));
  assert.notDeepEqual(sa, Array.from({ length: 5 }, () => d.next()));
  for (const v of sa) assert.ok(v >= 0 && v < 1);
});

test('同じ種から、同じ曲と譜面ができる', () => {
  for (const seed of [1, 12345, 987654321, 'abc']) {
    const a = JSON.stringify(generateSong(seed));
    const b = JSON.stringify(generateSong(seed));
    assert.equal(a, b);
  }
});

test('種は数値でも数字の文字列でも同じ（画面のSEED表示をURLに入れれば同じ曲）', () => {
  assert.equal(JSON.stringify(generateSong(12345)), JSON.stringify(generateSong('12345')));
  assert.equal(generateSong('12345').seed, 12345);
  const s = generateSong('hello');
  assert.equal(JSON.stringify(s), JSON.stringify(generateSong(s.seed)), '正規化した種をそのまま入れ直しても同じ');
});

test('Math.random に依存しない（差し替えても結果が変わらない）', () => {
  const orig = Math.random;
  Math.random = () => 0.123;
  const a = JSON.stringify(generateSong(777));
  Math.random = () => 0.987;
  const b = JSON.stringify(generateSong(777));
  Math.random = orig;
  assert.equal(a, b);
});

test('違う種からは違う曲ができる', () => {
  const sigs = new Set();
  for (const seed of SEEDS.slice(0, 60)) {
    const s = generateSong(seed);
    sigs.add(JSON.stringify([s.key, s.bpmStart, s.bpmEnd, s.notes.slice(0, 40).map((n) => [n.time.toFixed(3), n.midi])]));
  }
  assert.ok(sigs.size >= 55, `種ごとの違いが少なすぎる: ${sigs.size}/60`);
});

test('公平な譜面: 多数の種で、すべての条件を満たす', () => {
  for (const seed of SEEDS) {
    const problems = validateSong(generateSong(seed));
    assert.deepEqual(problems, [], `seed=${seed}: ${problems.slice(0, 3).join(' / ')}`);
  }
});

test('光の最低間隔(150ms)が守られる', () => {
  const min = CONFIG.chart.minGapMs / 1000;
  for (const seed of SEEDS) {
    const { notes } = generateSong(seed);
    for (let i = 1; i < notes.length; i++) {
      assert.ok(notes[i].time - notes[i - 1].time >= min - 1e-9, `seed=${seed} #${i}`);
    }
  }
});

test('光は出現してから届くまでに approachSec 以上見える（曲の開始より前に出現しない）', () => {
  for (const seed of SEEDS.slice(0, 50)) {
    const { notes } = generateSong(seed);
    assert.ok(notes[0].time >= CONFIG.timing.approachSec, `seed=${seed}`);
  }
});

test('テンポ: 100付近から160付近まで上がり、小節ごとの変化は小さい', () => {
  for (const seed of SEEDS.slice(0, 50)) {
    const { bars, bpmStart, bpmEnd } = generateSong(seed);
    assert.ok(bpmStart >= CONFIG.song.bpmStart[0] && bpmStart <= CONFIG.song.bpmStart[1]);
    assert.ok(bpmEnd >= CONFIG.song.bpmEnd[0] && bpmEnd <= CONFIG.song.bpmEnd[1]);
    assert.equal(bars[0].bpm, bpmStart);
    assert.equal(bars[bars.length - 1].bpm, bpmEnd);
    for (let i = 1; i < bars.length; i++) {
      assert.ok(bars[i].bpm >= bars[i - 1].bpm, 'テンポは下がらない');
      assert.ok(bars[i].bpm - bars[i - 1].bpm <= CONFIG.chart.maxTempoStepPerBar);
    }
  }
});

test('難易度: 光の密度が序盤より終盤で高い。序盤は4分音符だけで規則正しい', () => {
  let sumFirst = 0;
  let sumLast = 0;
  for (const seed of SEEDS.slice(0, 50)) {
    const { notes, bars } = generateSong(seed);
    const per = new Map();
    for (const n of notes) per.set(n.bar, (per.get(n.bar) || 0) + 1);
    const play = bars.filter((b) => b.playIndex >= 0);
    const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const first = avg(play.slice(0, 8).map((b) => per.get(b.index) || 0));
    const last = avg(play.slice(-8).map((b) => per.get(b.index) || 0));
    assert.ok(last > first * 1.2, `seed=${seed} first=${first} last=${last}`);
    sumFirst += first;
    sumLast += last;
    // 序盤(段階0)の小節は、毎拍の頭に1つずつだけ
    for (const b of play.filter((b) => b.tier === 0)) {
      const ticks = notes.filter((n) => n.bar === b.index).map((n) => n.tick);
      assert.deepEqual(ticks, [0, 12, 24, 36], `seed=${seed} bar=${b.index}`);
    }
  }
  assert.ok(sumLast > sumFirst * 1.5, `平均で終盤が1.5倍以上: ${sumFirst} → ${sumLast}`);
});

test('終盤の段階では、8分・3連符・裏拍（拍の頭を休んで裏で入る）が実際に現れる', () => {
  let triplets = 0;
  let syncopated = 0;
  let eighths = 0;
  for (const seed of SEEDS.slice(0, 80)) {
    const { notes } = generateSong(seed);
    const ticks = new Set(notes.map((n) => `${n.bar}:${n.tick}`));
    for (const n of notes) {
      const k = n.tick % 12;
      if (k === 6) eighths++;
      if (k === 4 || k === 8) triplets++;
      if (k === 6 && !ticks.has(`${n.bar}:${n.tick - 6}`)) syncopated++;
    }
  }
  assert.ok(eighths > 0 && triplets > 0 && syncopated > 0, JSON.stringify({ eighths, triplets, syncopated }));
});

test('光1つ1つに、曲の音（メロディの音）が必ず対応し、音階の中にある', () => {
  for (const seed of SEEDS.slice(0, 50)) {
    const s = generateSong(seed);
    for (const n of s.notes) {
      assert.equal(n.voice, 'lead');
      assert.ok(Number.isInteger(n.midi) && n.midi >= 60 && n.midi <= 84);
      assert.ok(s.key.scalePcs.includes(n.midi % 12));
    }
  }
});

test('伴奏がある: カウントイン、ドラム、ベース、コード。時刻順で曲の中に収まる', () => {
  const s = generateSong(2024);
  const kinds = new Set(s.backing.map((e) => e.kind));
  for (const k of ['kick', 'snare', 'hat', 'bass', 'chord']) assert.ok(kinds.has(k), k);
  assert.ok(s.backing[0].time === 0 && s.backing[0].kind === 'kick', 'カウントインから始まる');
  for (let i = 1; i < s.backing.length; i++) assert.ok(s.backing[i].time >= s.backing[i - 1].time);
  assert.ok(s.backing[s.backing.length - 1].time < s.duration);
});

test('間引き: 近すぎる組は強い拍を残し、間隔は必ず守られる', () => {
  const on = (time, strength) => ({ time, strength });
  const out = enforceMinGap([on(0, 4), on(0.1, 1), on(0.2, 3), on(0.25, 2), on(0.5, 1)], 0.15);
  assert.deepEqual(out.map((o) => o.time), [0, 0.2, 0.5]);
  const out2 = enforceMinGap([on(0, 1), on(0.1, 3)], 0.15);
  assert.deepEqual(out2.map((o) => o.time), [0.1]); // 弱い方が先なら、先を消す
});

test('検査自体が働く: 間隔違反・密度急増・曲外の光を検出できる', () => {
  const base = generateSong(5);
  const bad1 = { ...base, notes: base.notes.map((n, i) => (i === 3 ? { ...n, time: base.notes[2].time + 0.05 } : n)) };
  assert.ok(validateSong(bad1).some((m) => m.includes('間隔')));
  const bad2 = { ...base, notes: base.notes.map((n, i) => (i === 0 ? { ...n, time: 0.2 } : n)) };
  assert.ok(validateSong(bad2).some((m) => m.includes('出現')));
  const crowded = [];
  const bar = base.bars.find((b) => b.playIndex === 0);
  for (let i = 0; i < 20; i++) crowded.push({ ...base.notes[0], id: i, time: bar.start + 2 + i * 0.2, bar: bar.index, tick: i });
  assert.ok(validateSong({ ...base, notes: crowded }).some((m) => m.includes('急増')));
});
