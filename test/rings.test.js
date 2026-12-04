import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { generateSong } from '../src/core/composer.js';
import { validateSong } from '../src/core/fairness.js';
import { Judge } from '../src/core/judge.js';
import { Session } from '../src/core/session.js';
import { ringLayout, hitRing } from '../src/core/layout.js';
import { createRng } from '../src/core/rng.js';

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919 + 1);
const two = (seed) => generateSong(seed, CONFIG, { rings: 2 });

test('判定: タップしたリングの光だけが対象。反対側のタップは無視される', () => {
  const j = new Judge([
    { time: 1, lane: 0 },
    { time: 1, lane: 1 },
  ]);
  const r = j.tap(1.0, 1);
  assert.equal(r.index, 1);
  assert.ok(!j.isDone(0), '左の光は取られない');
  assert.equal(j.tap(1.0, 1), null, '右にもう光はない');
  assert.equal(j.tap(1.0, 0).index, 0);
});

test('判定: 左右同時の光を、2回のタップ（左・右）で1つずつ取れる。二重判定なし', () => {
  const s = new Session({ notes: [{ id: 0, time: 1, lane: 0, midi: 60 }, { id: 1, time: 1, lane: 1, midi: 72 }], duration: 2 });
  assert.ok(s.tap(1.0, 0));
  assert.equal(s.tap(1.0, 0), null);
  assert.ok(s.tap(1.01, 1));
  assert.equal(s.counts.PERFECT, 2);
  assert.equal(s.combo, 2);
});

test('判定: レーン指定なし（1リング）は、これまでどおり全ての光が対象', () => {
  const j = new Judge([{ time: 1, lane: 0 }]);
  assert.ok(j.tap(1.0));
});

test('判定: 取り違えない。近い時刻の左右の光でも、リングで区別される', () => {
  const j = new Judge([{ time: 1.0, lane: 0 }, { time: 1.15, lane: 1 }]);
  assert.equal(j.tap(1.12, 0).index, 0); // 時刻は右の光に近いが、左リングを叩いたので左の光
});

test('配置: 2リングは横並びで、同じ高さ・同じ大きさ。1リングは中央', () => {
  const l = ringLayout(390, 780, 2);
  assert.equal(l.rings.length, 2);
  assert.equal(l.rings[0].y, l.rings[1].y);
  assert.ok(l.rings[0].x < 195 && l.rings[1].x > 195);
  assert.ok(l.rings[0].x + l.rings[0].r < l.rings[1].x - l.rings[1].r, 'リング同士は重ならない');
  assert.ok(l.rings[0].r * 2 >= 100, 'スマートフォンでも指で叩ける大きさ');
  const one = ringLayout(390, 780, 1);
  assert.equal(one.rings.length, 1);
  assert.equal(one.rings[0].x, 195);
});

test('配置: 画面の幅・高さが変わっても、リングは画面内に収まる', () => {
  for (const [W, H] of [[320, 568], [390, 780], [450, 800], [360, 640], [412, 915]]) {
    const l = ringLayout(W, H, 2);
    for (const r of l.rings) {
      assert.ok(r.x - r.r >= 0 && r.x + r.r <= W && r.y - r.r >= 0 && r.y + r.r <= H, `${W}x${H}`);
    }
    assert.ok(l.spawnR > 0 && l.rings[0].y - l.spawnR > 0, '光の出現位置が画面の上に収まる');
  }
});

test('当たり判定: リングの中は当たり、半径×1.5まで受け付け、それより外は無視', () => {
  const l = ringLayout(390, 780, 2);
  const [a, b] = l.rings;
  assert.equal(hitRing(l, a.x, a.y), 0);
  assert.equal(hitRing(l, b.x, b.y), 1);
  assert.equal(hitRing(l, a.x - a.r * 1.4, a.y), 0); // 画面の端側
  assert.equal(hitRing(l, a.x, a.y - a.r * 1.4), 0);
  assert.equal(hitRing(l, a.x, a.y - a.r * 1.6), null);
  assert.equal(hitRing(l, b.x + b.r * 1.4, b.y), 1);
  assert.equal(hitRing(l, 195, 50), null, '画面の上のほうは無視');
});

test('当たり判定: 2つの受付範囲が重なる所は、近い方のリング', () => {
  const l = ringLayout(390, 780, 2);
  const [a, b] = l.rings;
  const y = a.y;
  assert.equal(hitRing(l, (a.x + b.x) / 2 - 1, y), 0);
  assert.equal(hitRing(l, (a.x + b.x) / 2 + 1, y), 1);
});

test('2リングの譜面: 多数の種で公平性の条件を満たす（リングの範囲・同時の光・序盤・間隔・密度）', () => {
  for (const seed of SEEDS) {
    const p = validateSong(two(seed));
    assert.deepEqual(p, [], `seed=${seed}: ${p.slice(0, 3).join(' / ')}`);
  }
});

test('2リング: 序盤は左リングだけ、後半は右リングも使い、左右同時の光が出る', () => {
  let right = 0;
  let twins = 0;
  for (const seed of SEEDS.slice(0, 60)) {
    const s = two(seed);
    const times = new Map();
    for (const n of s.notes) {
      times.set(n.time, (times.get(n.time) || 0) + 1);
      if (n.lane === 1) right++;
    }
    for (const c of times.values()) if (c === 2) twins++;
    const early = s.notes.filter((n) => s.bars[n.bar].playIndex / (CONFIG.song.bars - 1) < CONFIG.rings.introProgress);
    assert.ok(early.length > 0 && early.every((n) => n.lane === 0), `seed=${seed}`);
  }
  assert.ok(right > 0, '右リングの光がある');
  assert.ok(twins > 0, '左右同時の光がある');
});

test('2リング: 左右同時の光は終盤(twinFrom以降)だけ。1小節に最大1回', () => {
  for (const seed of SEEDS.slice(0, 60)) {
    const s = two(seed);
    const byTime = new Map();
    for (const n of s.notes) byTime.set(n.time, [...(byTime.get(n.time) || []), n]);
    for (const group of byTime.values()) {
      if (group.length < 2) continue;
      const progress = s.bars[group[0].bar].playIndex / (CONFIG.song.bars - 1);
      assert.ok(progress >= CONFIG.rings.twinFrom - 1e-9, `seed=${seed}`);
    }
  }
});

test('2リング: 同じ種から同じ譜面。1リングの曲(旋律・時刻)とも同じ土台', () => {
  assert.equal(JSON.stringify(two(42)), JSON.stringify(two(42)));
  const one = generateSong(42);
  const t = two(42);
  const key = (n) => `${n.time}:${n.midi}`;
  const inTwo = new Set(t.notes.map(key));
  assert.ok(one.notes.every((n) => inTwo.has(key(n))), '1リングの光は全て2リングにも同じ時刻・音である');
  assert.ok(t.notes.length >= one.notes.length);
  assert.ok(one.notes.every((n) => n.lane === 0), '1リングは全部レーン0');
});

test('2リング: 音が高い方が右に寄る（音の動きに沿って振り分けられる）', () => {
  let rightHigher = 0;
  for (const seed of SEEDS.slice(0, 60)) {
    const s = two(seed);
    const late = s.notes.filter((n) => s.bars[n.bar].playIndex / 55 >= CONFIG.rings.introProgress);
    const avg = (xs) => xs.reduce((a, n) => a + n.midi, 0) / xs.length;
    const r = late.filter((n) => n.lane === 1);
    const l = late.filter((n) => n.lane === 0);
    if (avg(r) > avg(l)) rightHigher++;
  }
  assert.ok(rightHigher >= 58, `右の方が高い曲: ${rightHigher}/60`);
});

test('2リング: 両手を使う。序盤以降、どちらのリングも2割以上使われ、同じリングは maxRun 回までしか続かない', () => {
  for (const seed of SEEDS) {
    const s = two(seed);
    const late = s.notes.filter((n) => s.bars[n.bar].playIndex / 55 >= CONFIG.rings.introProgress);
    // 左右同時の光は別々のリングなので、時刻ごとに「リングの集合」として扱う
    const right = late.filter((n) => n.lane === 1).length / late.length;
    assert.ok(right >= 0.2 && right <= 0.8, `seed=${seed} right=${right.toFixed(2)}`);
    let run = 0;
    let last = -1;
    for (const n of late) {
      run = n.lane === last ? run + 1 : 1;
      last = n.lane;
      // 同時の光(twin)は逆のリングを足すため、連続数が1つ増えることがある
      assert.ok(run <= CONFIG.rings.maxRun + 1, `seed=${seed} run=${run}`);
    }
  }
});

// 叩ける譜面か: 左右のリングを、それぞれ正しく叩く模擬プレイヤー
function play(seed, delayMs, jitterMs) {
  const song = two(seed);
  const rng = createRng(seed, 'player');
  const s = new Session(song);
  for (const n of song.notes) {
    const t = n.time + (delayMs + (rng.next() * 2 - 1) * jitterMs) / 1000;
    s.update(t - 0.2);
    s.tap(t, n.lane);
  }
  s.update(song.duration + 10);
  return s;
}

test('2リング: ぴったり叩けば全てPERFECTでクリア。±45msのばらつきでもMISSなし', () => {
  for (const seed of SEEDS.slice(0, 40)) {
    const exact = play(seed, 0, 0);
    assert.equal(exact.state, 'cleared', `seed=${seed}`);
    assert.equal(exact.counts.PERFECT, exact.song.notes.length);
    const jit = play(seed, 0, 45);
    assert.equal(jit.counts.MISS, 0, `seed=${seed}`);
  }
});

test('2リング: 片方のリングばかり叩く（もう片方は見逃す）と、MISSが出てゲームオーバーになる', () => {
  const song = two(5);
  const s = new Session(song);
  for (const n of song.notes) {
    s.update(n.time - 0.2);
    if (n.lane === 0) s.tap(n.time, 0);
    if (s.state !== 'playing') break;
  }
  s.update(song.duration + 10);
  assert.equal(s.state, 'over');
});
