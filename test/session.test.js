import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../src/core/session.js';

const song = (times) => ({
  notes: times.map((time, id) => ({ id, time, midi: 60 })),
  duration: times[times.length - 1] + 1,
});

test('命中でスコアとコンボが増え、判定の内訳に数えられる', () => {
  const s = new Session(song([1, 2, 3]));
  const r = s.tap(1.0);
  assert.equal(r.judgement, 'PERFECT');
  assert.equal(r.gain, 100);
  s.tap(2.07);
  assert.equal(s.combo, 2);
  assert.equal(s.score, 150);
  assert.deepEqual(s.counts, { PERFECT: 1, GREAT: 1, GOOD: 0, MISS: 0 });
  assert.equal(s.noteStates[0], 'PERFECT');
});

test('コンボ倍率: 10コンボ目から1.1倍', () => {
  const times = Array.from({ length: 12 }, (_, i) => i + 1);
  const s = new Session(song(times));
  const gains = times.map((t) => s.tap(t).gain);
  assert.equal(gains[8], 100); // 9コンボ目
  assert.equal(gains[9], 110); // 10コンボ目
  assert.equal(s.maxCombo, 12);
});

test('MISSでコンボが途切れ、最大コンボは残る', () => {
  const s = new Session(song([1, 2, 3, 4]));
  s.tap(1);
  s.tap(2);
  const ev = s.update(3.2);
  assert.equal(ev.filter((e) => e.type === 'miss').length, 1);
  assert.equal(s.combo, 0);
  assert.equal(s.maxCombo, 2);
  assert.equal(s.misses, 1);
  assert.equal(s.noteStates[2], 'MISS');
});

test('MISSが3回でゲームオーバー。以降のタップは無視される', () => {
  const s = new Session(song([1, 2, 3, 4, 5]));
  const ev = s.update(3.5);
  assert.deepEqual(
    ev.map((e) => e.type),
    ['miss', 'miss', 'miss', 'over'],
  );
  assert.equal(s.state, 'over');
  assert.equal(s.tap(4.0), null);
  assert.deepEqual(s.update(10), []);
  assert.equal(s.counts.MISS, 3);
});

test('3つ目のMISSで止まり、それ以降の光は数えない', () => {
  const s = new Session(song([1, 2, 3, 4, 5]));
  s.update(100);
  assert.equal(s.counts.MISS, 3);
  assert.equal(s.noteStates[3], null);
});

test('最後までMISS2回以内で生き残ると clear になる', () => {
  const s = new Session(song([1, 2, 3]));
  s.tap(1);
  s.tap(2);
  s.tap(3);
  assert.deepEqual(s.update(1), []);
  const ev = s.update(100);
  assert.deepEqual(ev.map((e) => e.type), ['clear']);
  assert.equal(s.state, 'cleared');
  assert.equal(s.tap(3), null);
});

test('同じタップ時刻の連打で2つ取れない（二重判定なし）', () => {
  const s = new Session(song([1, 1.15]));
  assert.ok(s.tap(1.07));
  assert.ok(s.tap(1.07)); // 2回目のタップが残りを取る
  assert.equal(s.tap(1.07), null);
  assert.equal(s.counts.PERFECT + s.counts.GREAT + s.counts.GOOD, 2);
});
