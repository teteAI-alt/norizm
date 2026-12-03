import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSong } from '../src/core/composer.js';
import { Session } from '../src/core/session.js';
import { createRng } from '../src/core/rng.js';

// 譜面が「人が叩ける」ことの確認: 一定のずれ・ばらつきで叩く模擬プレイヤーが、最後まで生き残れること。
function play(seed, delayMs, jitterMs) {
  const song = generateSong(seed);
  const rng = createRng(seed, 'player');
  const s = new Session(song);
  for (const n of song.notes) {
    const t = n.time + (delayMs + (rng.next() * 2 - 1) * jitterMs) / 1000;
    s.update(t - 0.2); // 時間を進める（直前の光の見逃しはここで確定）
    s.tap(t);
  }
  s.update(song.duration + 10);
  return s;
}

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 104729 + 3);

test('ぴったり叩けば、全光が命中してクリアになる（全PERFECT）', () => {
  for (const seed of SEEDS) {
    const s = play(seed, 0, 0);
    assert.equal(s.state, 'cleared', `seed=${seed}`);
    assert.equal(s.counts.MISS, 0);
    assert.equal(s.counts.PERFECT, s.song.notes.length);
  }
});

test('±45msのばらつきで叩いても、MISSなしでクリアできる（最小間隔150msでも取り違えない）', () => {
  for (const seed of SEEDS) {
    const s = play(seed, 0, 45);
    assert.equal(s.counts.MISS, 0, `seed=${seed}`);
    assert.equal(s.state, 'cleared');
  }
});

test('一定に60ms遅れる人（補正前）も、判定の窓の中なのでMISSにはならない。補正すると全てPERFECT側に寄る', () => {
  for (const seed of SEEDS.slice(0, 20)) {
    const late = play(seed, 60, 0);
    assert.equal(late.counts.MISS, 0);
    assert.equal(late.counts.PERFECT, 0); // 60msは GREAT
    const fixed = play(seed, 60 - 60, 0); // 補正で60ms早めたのと同じ
    assert.equal(fixed.counts.PERFECT, fixed.song.notes.length);
  }
});

test('2連打（同時刻のタップ）で、隣の光を取りすぎない', () => {
  const song = generateSong(11);
  const s = new Session(song);
  const n = song.notes[0];
  s.update(n.time - 0.2);
  s.tap(n.time);
  s.tap(n.time); // 2回目: 次の光は150ms以上先なので届かない（窓は±120ms）
  assert.equal(s.counts.PERFECT, 1);
});
