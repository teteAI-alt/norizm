// 乱数の種からの決定的な乱数。Math.random はコア処理では使わない。

/** 種と用途名から32bitの整数を作る（FNV-1a）。用途ごとに独立した乱数列を作るために使う。 */
export function mixSeed(seed, salt = '') {
  const s = `${seed}:${salt}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 数値・文字列どちらの種も 0..2^32-1 の整数にそろえる。 */
export function normalizeSeed(v) {
  if (typeof v === 'string' && /^\d{1,10}$/.test(v)) v = Number(v); // URLの ?seed=12345 と画面表示のSEEDを同じ曲にする
  if (typeof v === 'number' && Number.isFinite(v)) return Math.floor(Math.abs(v)) >>> 0;
  return mixSeed(String(v), 'seed');
}

/** mulberry32。同じ(seed, salt)なら必ず同じ列。 */
export function createRng(seed, salt = '') {
  let a = mixSeed(normalizeSeed(seed), salt);
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** min..max（両端を含む）の整数 */
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    /** items から重み付きで1つ選ぶ。weightOf(item) が重み。 */
    weighted(items, weightOf) {
      let total = 0;
      for (const it of items) total += weightOf(it);
      let r = next() * total;
      for (const it of items) {
        r -= weightOf(it);
        if (r < 0) return it;
      }
      return items[items.length - 1];
    },
  };
}
