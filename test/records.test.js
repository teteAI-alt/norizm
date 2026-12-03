import test from 'node:test';
import assert from 'node:assert/strict';
import { applyResult, defaultSave, sanitizeSave } from '../src/core/records.js';

test('最高スコアを超えたときだけ newBest になる', () => {
  const s0 = defaultSave();
  const a = applyResult(s0, { score: 500, maxCombo: 12 });
  assert.equal(a.newBest, true);
  assert.equal(a.save.bestScore, 500);
  const b = applyResult(a.save, { score: 300, maxCombo: 30 });
  assert.equal(b.newBest, false);
  assert.equal(b.save.bestScore, 500);
  assert.equal(b.save.bestCombo, 30); // 最大コンボは別に更新
  const c = applyResult(b.save, { score: 500, maxCombo: 1 });
  assert.equal(c.newBest, false); // 同点は更新ではない
  assert.equal(s0.bestScore, 0, '元のデータは変えない');
});

test('スコア0は更新扱いにしない', () => {
  assert.equal(applyResult(defaultSave(), { score: 0, maxCombo: 0 }).newBest, false);
});

test('壊れた保存データは安全な値に直る', () => {
  assert.deepEqual(sanitizeSave(null), defaultSave());
  assert.deepEqual(sanitizeSave('x'), defaultSave());
  const s = sanitizeSave({ bestScore: -5, bestCombo: 'a', calibrationMs: 99999, audioEnabled: 'yes' });
  assert.equal(s.bestScore, 0);
  assert.equal(s.bestCombo, 0);
  assert.equal(s.calibrationMs, 300);
  assert.equal(s.audioEnabled, true);
  assert.equal(sanitizeSave({ bestScore: 1234.9 }).bestScore, 1234);
  assert.equal(sanitizeSave({ audioEnabled: false }).audioEnabled, false);
});
