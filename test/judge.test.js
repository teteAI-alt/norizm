import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, Judge } from '../src/core/judge.js';

const mk = (...times) => times.map((time, id) => ({ id, time }));

test('判定の境目: ±40/80/120ms ちょうどは内側、わずかに超えると外側', () => {
  const cases = [
    [0, 'PERFECT'],
    [0.04, 'PERFECT'],
    [-0.04, 'PERFECT'],
    [0.0401, 'GREAT'],
    [-0.0401, 'GREAT'],
    [0.08, 'GREAT'],
    [0.0801, 'GOOD'],
    [0.12, 'GOOD'],
    [-0.12, 'GOOD'],
    [0.1201, null],
    [-0.1201, null],
  ];
  for (const [delta, want] of cases) assert.equal(classify(delta), want, `delta=${delta}`);
});

test('浮動小数の誤差があっても境目がぶれない（1.04 - 1.0 など）', () => {
  assert.equal(classify(1.04 - 1.0), 'PERFECT');
  assert.equal(classify(2.08 - 2.0), 'GREAT');
  assert.equal(classify(3.12 - 3.0), 'GOOD');
  assert.equal(classify(0.7 - 0.58), 'GOOD');
});

test('tap: 判定は光の時刻とのずれで決まり、delta の符号は 早い=負 / 遅い=正', () => {
  const j = new Judge(mk(1, 2, 3));
  const r1 = j.tap(0.97);
  assert.equal(r1.index, 0);
  assert.equal(r1.judgement, 'PERFECT');
  assert.ok(r1.delta < 0);
  const r2 = j.tap(2.1);
  assert.equal(r2.index, 1);
  assert.equal(r2.judgement, 'GOOD');
  assert.ok(r2.delta > 0);
});

test('二重判定が起きない: 同じ光は1回しか判定されない', () => {
  const j = new Judge(mk(1));
  assert.ok(j.tap(1.0));
  assert.equal(j.tap(1.0), null);
  assert.equal(j.tap(1.01), null);
  assert.deepEqual(j.sweep(5), []); // 判定済みはMISSにもならない
});

test('1回のタップで判定されるのは1つの光だけ（近い光が2つ窓に入っていても）', () => {
  const j = new Judge(mk(1.0, 1.1)); // 100ms差：どちらも窓の中
  const r = j.tap(1.06);
  assert.equal(r.index, 1); // 近い方（40ms差 < 60ms差）
  assert.ok(!j.isDone(0), 'もう一方は判定されない');
  const r2 = j.tap(1.06);
  assert.equal(r2.index, 0); // 2回目のタップで残りを取る
  assert.equal(j.tap(1.06), null);
});

test('同じ距離なら早い方の光を先に取る', () => {
  const j = new Judge(mk(1.0, 1.1));
  assert.equal(j.tap(1.05).index, 0);
});

test('どの光にも届かないタップは無視される（MISSにはならない）', () => {
  const j = new Judge(mk(2));
  assert.equal(j.tap(1.0), null); // 早すぎる
  assert.equal(j.tap(2.5), null); // 遅すぎる
  assert.ok(!j.isDone(0));
});

test('sweep: 窓(120ms)＋猶予(30ms)が過ぎた光だけがMISSになる', () => {
  const j = new Judge(mk(1, 2));
  assert.deepEqual(j.sweep(1.15), []); // 窓の中
  assert.deepEqual(j.sweep(1.1500), []);
  assert.deepEqual(j.sweep(1.16), [{ index: 0, judgement: 'MISS' }]);
  assert.deepEqual(j.sweep(1.2), []); // 二重にMISSにならない
});

test('MISS確定済みの光はもう取れない', () => {
  const j = new Judge(mk(1));
  j.sweep(1.2);
  assert.equal(j.tap(1.1), null);
});

test('猶予の間に届いた遅れ気味のタップはまだ取れる', () => {
  const j = new Judge(mk(1));
  j.sweep(1.14); // まだMISSにならない
  assert.equal(j.tap(1.12).judgement, 'GOOD');
});

test('sweep は複数の見逃しを時刻順に返す', () => {
  const j = new Judge(mk(1, 1.5, 2));
  assert.deepEqual(
    j.sweep(3).map((m) => m.index),
    [0, 1, 2],
  );
});
