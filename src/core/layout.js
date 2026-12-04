// リングの配置と、タップ位置からどのリングかを決める処理（描画・DOMには依存しない。座標だけ）。
import { CONFIG } from '../config.js';

/**
 * @param W,H ゲーム領域の大きさ
 * @param rings 1 または 2
 * @returns {{rings:{x:number,y:number,r:number}[], spawnR:number, fromAbove:boolean}}
 */
export function ringLayout(W, H, rings) {
  const u = Math.min(W, H);
  if (rings === 2) {
    // 横並び。親指が届く、画面の中央より少し下。光は上から来る（指で隠れにくい）
    const r = Math.min(W * 0.17, H * 0.12);
    const y = H * 0.64;
    return { rings: [{ x: W * 0.27, y, r }, { x: W * 0.73, y, r }], spawnR: y - H * 0.14, fromAbove: true };
  }
  // 光は真上から落ちてくる。出現位置は画面の上のほう（スコア表示の下）
  return { rings: [{ x: W / 2, y: H * 0.5, r: u * 0.16 }], spawnR: H * 0.36, fromAbove: false };
}

/**
 * タップ位置から、そのリングの番号を返す。リングの半径×hitScale まで受け付け、重なる場合は近い方。
 * どのリングの近くでもなければ null（無視する）。
 */
export function hitRing(layout, x, y, scale = CONFIG.rings.hitScale) {
  let best = null;
  let bestD = Infinity;
  layout.rings.forEach((ring, i) => {
    const d = Math.hypot(x - ring.x, y - ring.y);
    if (d <= ring.r * scale && d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}
