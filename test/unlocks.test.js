import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { unlockedRings, nextUnlock, newlyUnlocked, unlockScore } from '../src/core/unlocks.js';
import { applyResult, defaultSave } from '../src/core/records.js';

const [A, B, C] = CONFIG.unlocks.ringScores;
const withBest = (bestScore, bestScore2 = 0) => ({ ...defaultSave(), bestScore, bestScore2 });

test('最高スコアがしきい値ちょうどで解放される。未満では解放されない', () => {
  assert.equal(unlockedRings(withBest(0)), 0);
  assert.equal(unlockedRings(withBest(A - 1)), 0);
  assert.equal(unlockedRings(withBest(A)), 1);
  assert.equal(unlockedRings(withBest(B - 1)), 1);
  assert.equal(unlockedRings(withBest(B)), 2);
  assert.equal(unlockedRings(withBest(C)), 3);
  assert.equal(unlockedRings(withBest(C * 10)), 3, '上限で止まる');
});

test('1リングと2リングの高い方で数える', () => {
  assert.equal(unlockScore(withBest(100, 9000)), 9000);
  assert.equal(unlockedRings(withBest(100, A)), 1);
  assert.equal(unlockedRings(withBest(B, 100)), 2);
});

test('次の解放スコア。すべて解放済みなら null', () => {
  assert.equal(nextUnlock(withBest(0)), A);
  assert.equal(nextUnlock(withBest(A)), B);
  assert.equal(nextUnlock(withBest(C)), null);
});

test('新しく解放された本数: プレイの結果でしきい値を越えたときだけ。下がることはない', () => {
  const before = withBest(A - 10);
  const r = applyResult(before, { score: A + 5, maxCombo: 30 }, 1);
  assert.equal(newlyUnlocked(before, r.save), 1);
  const lower = applyResult(r.save, { score: 100, maxCombo: 1 }, 1);
  assert.equal(newlyUnlocked(r.save, lower.save), 0);
  assert.equal(unlockedRings(lower.save), 1, '最高記録が下がらないので、解放は消えない');
  const jump = applyResult(defaultSave(), { score: C + 1, maxCombo: 99 }, 2);
  assert.equal(newlyUnlocked(defaultSave(), jump.save), 3, '一度に複数解放されることもある');
});

test('しきい値は昇順（順に解放される）', () => {
  const l = CONFIG.unlocks.ringScores;
  for (let i = 1; i < l.length; i++) assert.ok(l[i] > l[i - 1]);
});
