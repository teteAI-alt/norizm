// 判定。描画や音には依存しない。時刻はすべて「曲の時刻（秒）」で、タップした時刻をそのまま使う。
import { CONFIG } from '../config.js';

export const JUDGEMENTS = ['PERFECT', 'GREAT', 'GOOD', 'MISS'];

/**
 * ずれ(秒)から判定を返す。窓の外なら null。境界は含む。
 * @param {number} deltaSec タップ時刻 - 光の時刻（負なら早い）
 */
export function classify(deltaSec, cfg = CONFIG.judge) {
  const ms = Math.abs(deltaSec) * 1000;
  const eps = cfg.boundaryEpsMs;
  if (ms <= cfg.perfectMs + eps) return 'PERFECT';
  if (ms <= cfg.greatMs + eps) return 'GREAT';
  if (ms <= cfg.goodMs + eps) return 'GOOD';
  return null;
}

/**
 * 光の判定を管理する。1回のタップで判定するのは1つの光だけ、1つの光は1回しか判定されない。
 * notes は time(秒) 昇順の配列。
 */
export class Judge {
  constructor(notes, cfg = CONFIG.judge) {
    this.notes = notes;
    this.cfg = cfg;
    this.done = new Uint8Array(notes.length); // 1=判定済み（命中・MISSのどちらでも）
    this.head = 0; // これより前はすべて判定済み
  }

  isDone(i) {
    return this.done[i] === 1;
  }

  _advance() {
    while (this.head < this.notes.length && this.done[this.head]) this.head++;
  }

  /**
   * タップ。窓の中にある未判定の光のうち、最も近い1つだけを判定する。
   * どの光にも届かないタップは null（無視。MISSにはしない）。
   * lane を渡すと、そのリング(レーン)の光だけを対象にする。省略すると全部（1リングモード）。
   * @returns {{index:number, judgement:string, delta:number}|null}
   */
  tap(t, lane) {
    const { goodMs, boundaryEpsMs } = this.cfg;
    const reach = (goodMs + boundaryEpsMs) / 1000;
    let best = -1;
    let bestAbs = Infinity;
    for (let i = this.head; i < this.notes.length; i++) {
      const d = t - this.notes[i].time;
      if (d < -reach) break; // 以降はもっと先の光
      if (this.done[i]) continue;
      if (lane !== undefined && (this.notes[i].lane ?? 0) !== lane) continue;
      const a = Math.abs(d);
      if (a <= reach && a < bestAbs) {
        best = i;
        bestAbs = a;
      }
    }
    if (best < 0) return null;
    const delta = t - this.notes[best].time;
    const judgement = classify(delta, this.cfg);
    if (!judgement) return null;
    this.done[best] = 1;
    this._advance();
    return { index: best, judgement, delta };
  }

  /**
   * 窓が閉じた（＋猶予が過ぎた）未判定の光をMISSにする。時刻順。
   * @returns {{index:number, judgement:'MISS'}[]}
   */
  sweep(now) {
    const { goodMs, boundaryEpsMs, sweepGraceMs } = this.cfg;
    const closeAfter = (goodMs + boundaryEpsMs + sweepGraceMs) / 1000;
    const out = [];
    for (let i = this.head; i < this.notes.length; i++) {
      if (this.notes[i].time + closeAfter >= now) break;
      if (this.done[i]) continue;
      this.done[i] = 1;
      out.push({ index: i, judgement: 'MISS' });
    }
    this._advance();
    return out;
  }
}
