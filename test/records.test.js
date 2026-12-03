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

test('最高記録はモード(1リング/2リング)ごとに別々', () => {
  const a = applyResult(defaultSave(), { score: 500, maxCombo: 10 }, 1);
  const b = applyResult(a.save, { score: 300, maxCombo: 5 }, 2);
  assert.equal(b.newBest, true, '2リングでは初めての記録');
  assert.equal(b.save.bestScore, 500);
  assert.equal(b.save.bestScore2, 300);
  assert.equal(b.save.bestCombo2, 5);
  assert.equal(applyResult(b.save, { score: 400, maxCombo: 1 }, 1).newBest, false);
});

test('保存データのモード: 2以外は1に直る。古い保存データ（2リング項目なし）も読める', () => {
  assert.equal(sanitizeSave({ rings: 2 }).rings, 2);
  assert.equal(sanitizeSave({ rings: 3 }).rings, 1);
  const old = sanitizeSave({ bestScore: 900, bestCombo: 20, calibrationMs: 10, audioEnabled: false });
  assert.equal(old.bestScore2, 0);
  assert.equal(old.bestScore, 900);
});
