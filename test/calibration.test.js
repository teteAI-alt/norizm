import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateOffset, clampOffset } from '../src/core/calibration.js';

const clicks = Array.from({ length: 12 }, (_, i) => 10 + i * 0.6);
const tapsWith = (fn) => clicks.map((c, i) => c + fn(i) / 1000);

test('一定に遅れてタップする人は、その遅れが補正値になる', () => {
  const r = estimateOffset(tapsWith(() => 60), clicks);
  assert.equal(r.offsetMs, 60);
  assert.equal(r.used, 12);
  assert.equal(r.spreadMs, 0);
});

test('早めにタップする人は負の補正値になる', () => {
  assert.equal(estimateOffset(tapsWith(() => -35), clicks).offsetMs, -35);
});

test('ばらつきがあっても平均に近い値になり、極端な外れ値は除かれる', () => {
  const jitter = [10, -10, 5, -5, 0, 8, -8, 3, -3, 0, 6, 400]; // 最後は外れ値（ただし窓の外＝無視）
  const r = estimateOffset(tapsWith((i) => 50 + jitter[i]), clicks);
  assert.ok(Math.abs(r.offsetMs - 50) <= 3, `offset=${r.offsetMs}`);
  const r2 = estimateOffset(tapsWith((i) => (i === 3 ? 200 : 50)), clicks); // 窓の中の外れ値
  assert.equal(r2.offsetMs, 50);
  assert.equal(r2.used, 11);
});

test('1つのクリックに連打しても偏らない（最も近い1タップだけ使う）', () => {
  const taps = [...tapsWith(() => 40), ...clicks.map((c) => c + 0.2)]; // 各クリックに +40ms と +200ms
  assert.equal(estimateOffset(taps, clicks).offsetMs, 40);
});

test('使えるタップが足りなければ null（やり直し）', () => {
  assert.equal(estimateOffset(clicks.slice(0, 5).map((c) => c + 0.03), clicks), null);
  assert.equal(estimateOffset([], clicks), null);
  assert.equal(estimateOffset(clicks.map((c) => c + 0.3), clicks), null); // クリックの中間＝全部が窓の外
});

test('補正値は範囲(-300〜300ms)に収まる。手動調整の丸めも同じ関数', () => {
  assert.equal(clampOffset(999), 300);
  assert.equal(clampOffset(-999), -300);
  assert.equal(clampOffset(12.6), 13);
});
