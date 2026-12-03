import test from 'node:test';
import assert from 'node:assert/strict';
import { comboMultiplier, pointsFor } from '../src/core/score.js';

test('配点: PERFECT 100 / GREAT 50 / GOOD 20、MISSは0（コンボ倍率1.0のとき）', () => {
  assert.equal(pointsFor('PERFECT', 1), 100);
  assert.equal(pointsFor('GREAT', 1), 50);
  assert.equal(pointsFor('GOOD', 1), 20);
  assert.equal(pointsFor('MISS', 1), 0);
  assert.equal(pointsFor('???', 1), 0);
});

test('倍率: 10コンボごとに+0.1、最大2.0', () => {
  assert.equal(comboMultiplier(0), 1);
  assert.equal(comboMultiplier(9), 1);
  assert.equal(comboMultiplier(10), 1.1);
  assert.equal(comboMultiplier(25), 1.2);
  assert.equal(comboMultiplier(100), 2);
  assert.equal(comboMultiplier(1000), 2);
});

test('倍率が得点に反映される', () => {
  assert.equal(pointsFor('PERFECT', 10), 110);
  assert.equal(pointsFor('GOOD', 50), 30);
  assert.equal(pointsFor('PERFECT', 200), 200);
});

test('倍率は単調に増える', () => {
  let prev = 0;
  for (let c = 0; c < 300; c++) {
    const m = comboMultiplier(c);
    assert.ok(m >= prev);
    prev = m;
  }
});
