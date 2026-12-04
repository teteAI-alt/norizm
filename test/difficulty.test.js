import test from 'node:test';
import assert from 'node:assert/strict';
import { progressOf, tempoAt, tierAt, variationAt } from '../src/core/difficulty.js';

test('進行度は0..1に収まる', () => {
  assert.equal(progressOf(0, 56), 0);
  assert.equal(progressOf(55, 56), 1);
  assert.equal(progressOf(100, 56), 1);
  assert.equal(progressOf(0, 1), 0);
});

test('テンポは両端の値になり、単調に増える', () => {
  assert.equal(tempoAt(0, 100, 160), 100);
  assert.equal(tempoAt(1, 100, 160), 160);
  let prev = 0;
  for (let i = 0; i <= 100; i++) {
    const b = tempoAt(i / 100, 100, 160);
    assert.ok(b >= prev);
    prev = b;
  }
});

test('段階は 4分(0)→8分(1)→3連符(2)→裏拍(3) の順に上がり、戻らない', () => {
  assert.equal(tierAt(0), 0);
  assert.equal(tierAt(0.17), 0);
  assert.equal(tierAt(0.18), 1);
  assert.equal(tierAt(0.42), 2);
  assert.equal(tierAt(0.65), 3);
  assert.equal(tierAt(1), 3);
  let prev = 0;
  for (let i = 0; i <= 200; i++) {
    const t = tierAt(i / 200);
    assert.ok(t >= prev);
    prev = t;
  }
});

test('リズムの変化は序盤0、終盤で最大、なめらかに増える', () => {
  assert.equal(variationAt(0), 0);
  assert.equal(variationAt(0.3), 0);
  assert.ok(variationAt(0.5) > 0);
  assert.ok(variationAt(1) <= 0.6 + 1e-12);
  let prev = 0;
  for (let i = 0; i <= 100; i++) {
    const v = variationAt(i / 100);
    assert.ok(v >= prev);
    prev = v;
  }
});
