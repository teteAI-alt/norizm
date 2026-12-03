import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { Energy, milestoneAt } from '../src/core/layers.js';
import { beatPhase, beatPulse } from '../src/core/beat.js';
import { generateSong } from '../src/core/composer.js';
import { Session } from '../src/core/session.js';

test('命中するほど層が順に加わる。最初は土台(drums)だけ', () => {
  const e = new Energy();
  assert.deepEqual(e.activeLayers(), []);
  const seen = [];
  for (let i = 0; i < 60; i++) {
    e.hit('PERFECT');
    const n = e.activeLayers().length;
    if (seen[seen.length - 1] !== n) seen.push(n);
  }
  assert.deepEqual(seen, [0, 1, 2, 3, 4]);
  assert.deepEqual(e.activeLayers(), ['snare', 'bass', 'chord', 'arp']);
  assert.equal(e.value, CONFIG.energy.max, '上限で止まる');
});

test('MISSで層が少し減る（全部は抜けない）。下限は0', () => {
  const e = new Energy();
  for (let i = 0; i < 100; i++) e.hit('PERFECT');
  e.miss();
  assert.deepEqual(e.activeLayers(), ['snare', 'bass', 'chord']); // 高音の層だけが抜ける
  for (let i = 0; i < 10; i++) e.miss();
  assert.equal(e.value, 0);
  assert.deepEqual(e.activeLayers(), []);
});

test('PERFECTの方がGOODよりエネルギーが増える。MISS・不明な判定は増えない', () => {
  const a = new Energy();
  const b = new Energy();
  a.hit('PERFECT');
  b.hit('GOOD');
  assert.ok(a.value > b.value);
  const c = new Energy();
  c.hit('MISS');
  assert.equal(c.value, 0);
});

test('コンボの節目: 10/25/50/100 ちょうどのときだけ', () => {
  for (const c of [10, 25, 50, 100]) assert.equal(milestoneAt(c), c);
  for (const c of [0, 1, 9, 11, 24, 99, 101]) assert.equal(milestoneAt(c), null);
});

test('Sessionがエネルギーを更新する（命中で増え、MISSで減る）', () => {
  const song = { notes: [1, 2, 3].map((time, id) => ({ id, time, midi: 60 })), duration: 4 };
  const s = new Session(song);
  s.tap(1);
  s.tap(2);
  const before = s.energy.value;
  assert.ok(before > 0);
  s.update(3.5);
  assert.ok(s.energy.value < before || s.energy.value === 0);
});

test('拍の位相: 小節と拍の頭で phase=0、拍の中で0..1、曲の外はnull', () => {
  const song = generateSong(9);
  const bar = song.bars[3];
  const p0 = beatPhase(song, bar.start);
  assert.deepEqual([p0.bar, p0.beat], [3, 0]);
  assert.ok(Math.abs(p0.phase) < 1e-9);
  const p = beatPhase(song, bar.start + bar.beatDur * 2.5);
  assert.deepEqual([p.bar, p.beat], [3, 2]);
  assert.ok(Math.abs(p.phase - 0.5) < 1e-9);
  assert.equal(beatPhase(song, -0.1), null);
  assert.equal(beatPhase(song, song.duration + 1), null);
  const last = beatPhase(song, song.duration - 1e-6);
  assert.equal(last.bar, song.bars.length - 1);
});

test('拍の明るさ: 拍の頭が最大で単調に減衰し、0..1に収まる。小節の頭が最も強い', () => {
  const song = generateSong(9);
  const bar = song.bars[5];
  let prev = 2;
  for (let i = 0; i < 20; i++) {
    const v = beatPulse(beatPhase(song, bar.start + (bar.beatDur * i) / 20));
    assert.ok(v >= 0 && v <= 1 && v <= prev + 1e-12);
    prev = v;
  }
  assert.ok(beatPulse(beatPhase(song, bar.start)) > beatPulse(beatPhase(song, bar.start + bar.beatDur)));
  assert.equal(beatPulse(null), 0);
});

test('伴奏の各音に層が付き、層の音（snare/bass/chord/arp）が曲全体にある', () => {
  const s = generateSong(2024);
  for (const e of s.backing) assert.ok(typeof e.layer === 'string', JSON.stringify(e));
  const layers = new Set(s.backing.map((e) => e.layer));
  for (const l of ['drums', ...CONFIG.energy.layers.map((x) => x.id)]) assert.ok(layers.has(l), l);
  // 層のidは設定とずれていない
  for (const l of layers) assert.ok(l === 'drums' || CONFIG.energy.layers.some((x) => x.id === l), l);
});
