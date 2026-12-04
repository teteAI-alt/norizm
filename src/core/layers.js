// 盛り上がり。エネルギー(命中で増え、MISSで減る)から、鳴らす楽器の層を決める。
// 「コンボ数」ではなくエネルギーを使うので、MISSしても層が全部は抜けず、少し減るだけになる。
import { CONFIG } from '../config.js';

export class Energy {
  constructor(cfg = CONFIG.energy) {
    this.cfg = cfg;
    this.value = 0;
  }

  hit(judgement) {
    this.value = Math.min(this.cfg.max, this.value + (this.cfg.gain[judgement] || 0));
  }

  miss() {
    this.value = Math.max(0, this.value - this.cfg.missLoss);
  }

  /** 鳴らす層のid（追加順）。drums は含めない（常に鳴る）。 */
  activeLayers() {
    return this.cfg.layers.filter((l) => this.value >= l.at).map((l) => l.id);
  }

  /** 0..1。背景などの強さに使う。 */
  level() {
    return this.value / this.cfg.max;
  }
}

/** コンボがちょうど節目に達したか。達したなら節目の数、でなければ null。 */
export function milestoneAt(combo, list = CONFIG.fx.milestones) {
  return list.includes(combo) ? combo : null;
}
