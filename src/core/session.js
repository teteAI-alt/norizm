// 1プレイの進行（判定・スコア・コンボ・MISS・終了）。描画・音・時計には依存しない。
// 時刻はすべて曲の時刻（秒）。呼び出し側がオーディオの時計から換算して渡す。
import { CONFIG } from '../config.js';
import { Judge } from './judge.js';
import { pointsFor } from './score.js';
import { Energy } from './layers.js';

export class Session {
  constructor(song, cfg = CONFIG) {
    this.song = song;
    this.cfg = cfg;
    this.judge = new Judge(song.notes, cfg.judge);
    /** 光ごとの結果: null(未判定) | 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS' */
    this.noteStates = new Array(song.notes.length).fill(null);
    this.state = 'playing'; // 'playing' | 'over' | 'cleared'
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.misses = 0;
    this.counts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
    this.energy = new Energy(cfg.energy);
    this.endTime = song.duration + cfg.timing.endMarginSec;
  }

  /** タップ。t はタップした時刻（曲の時刻・補正済み）、lane はタップしたリング（1リングなら省略）。命中すれば結果を、無視なら null。 */
  tap(t, lane) {
    if (this.state !== 'playing') return null;
    const r = this.judge.tap(t, lane);
    if (!r) return null;
    this.counts[r.judgement]++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const gain = pointsFor(r.judgement, this.combo, this.cfg.score);
    this.score += gain;
    this.noteStates[r.index] = r.judgement;
    this.energy.hit(r.judgement);
    return { type: 'hit', note: this.song.notes[r.index], ...r, gain, combo: this.combo };
  }

  /** 時間を進める。見逃し(MISS)・ゲームオーバー・曲の終わりを返す。 */
  update(now) {
    const events = [];
    if (this.state !== 'playing') return events;
    for (const m of this.judge.sweep(now)) {
      this.counts.MISS++;
      this.misses++;
      this.combo = 0;
      this.energy.miss();
      this.noteStates[m.index] = 'MISS';
      events.push({ type: 'miss', note: this.song.notes[m.index], index: m.index });
      if (this.misses >= this.cfg.life.maxMiss) {
        this.state = 'over';
        events.push({ type: 'over' });
        return events;
      }
    }
    if (now >= this.endTime) {
      this.state = 'cleared';
      events.push({ type: 'clear' });
    }
    return events;
  }
}
