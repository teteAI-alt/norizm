// Canvas描画。ゲームの状態は読むだけで、変えない。時刻は呼び出し側が渡す曲の時刻（オーディオの時計）。
// 光とリングは常に最前面ではっきり見えるよう、背景や粒子は控えめに描く。強い点滅はしない。
import { CONFIG } from './config.js';
import { ringLayout } from './core/layout.js';

const NEON = ['#19f3ff', '#3a7bff', '#9b5cff', '#ff3df2'];
const JUDGE_COLOR = { PERFECT: '#19f3ff', GREAT: '#9b5cff', GOOD: '#3a7bff', MISS: '#ff4d6d' };

export function createRenderer(canvas) {
  const g = canvas.getContext('2d');
  let W = 0;
  let H = 0;
  let dpr = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
  }

  const glow = (color, blur) => {
    g.shadowColor = color;
    g.shadowBlur = blur;
  };

  function text(str, x, y, size, color, align = 'center', alpha = 1) {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.font = `700 ${size}px system-ui, -apple-system, "Hiragino Sans", sans-serif`;
    g.fillText(str, x, y);
    g.globalAlpha = 1;
  }

  const frac = (x) => x - Math.floor(x);

  /**
   * @param v {{phase:string, rings:1|2, songTime:number, song?:object, session?:object, popups:object[], pulses:object[],
   *            particles:object[], banners:object[], taps:number[], pulse:number, level:number, wall:number}}
   */
  function draw(v) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const u = Math.min(W, H);
    const layout = ringLayout(W, H, v.rings || 1);
    const rings = layout.rings;
    const cx = W / 2;
    const cy = rings.reduce((a, r) => a + r.y, 0) / rings.length;
    const ringR = rings[0].r;
    const two = layout.fromAbove;

    // 背景: 盛り上がり(エネルギー)で色が青→紫→マゼンタに寄り、拍に合わせてゆっくり明るさが揺れる
    const pulse = v.pulse || 0;
    const level = v.level || 0;
    const bgR = u * (0.7 + 0.15 * pulse);
    const grad = g.createRadialGradient(cx, cy, ringR * 0.5, cx, cy, bgR);
    const hue = 200 + level * 120; // 200(青) → 320(マゼンタ)
    grad.addColorStop(0, `hsla(${hue}, 100%, 50%, ${0.1 + 0.1 * level + 0.08 * pulse * CONFIG.fx.beatGlow * 2})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // リング（拍に合わせて少し太く・明るくなる。叩いた瞬間は、パッドのように一瞬ふくらんで光る）
    rings.forEach((ring, i) => {
      const press = v.taps && v.taps[i] ? Math.max(0, 1 - (v.wall - v.taps[i]) / 160) : 0;
      if (two) {
        g.fillStyle = `rgba(25,243,255,${0.05 + 0.2 * press})`;
        g.beginPath();
        g.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        g.fill();
      }
      g.lineWidth = Math.max(3, u * 0.012) * (1 + pulse * CONFIG.fx.beatGlow + press * 0.6);
      g.strokeStyle = '#19f3ff';
      glow('#19f3ff', 14 + 16 * pulse * CONFIG.fx.beatGlow * 2 + 14 * press);
      g.beginPath();
      g.arc(ring.x, ring.y, ring.r * (1 + press * 0.05), 0, Math.PI * 2);
      g.stroke();
    });
    // 解放した追加リング（見た目だけ。判定のリングより細く、外側に重ねる）。
    // 鳴っている楽器の層が増えるほど、内側から順に明るくなる。拍に合わせて少し揺れる。
    const extra = v.extraRings || 0;
    if (extra > 0) {
      const lit = v.session ? v.session.energy.activeLayers().length : 0;
      const colors = ['#3a7bff', '#9b5cff', '#ff3df2'];
      rings.forEach((ring) => {
        for (let k = 1; k <= extra; k++) {
          const on = lit >= k;
          g.globalAlpha = 0.22 + (on ? 0.33 : 0) + pulse * 0.3;
          g.strokeStyle = colors[(k - 1) % colors.length];
          g.lineWidth = Math.max(1.5, u * 0.004);
          glow(colors[(k - 1) % colors.length], on ? 10 : 4);
          g.beginPath();
          g.arc(ring.x, ring.y, ring.r * (1 + CONFIG.unlocks.ringStep * k), 0, Math.PI * 2);
          g.stroke();
        }
      });
      g.globalAlpha = 1;
      glow('transparent', 0);
    }
    // 波紋（PERFECTは大きく2重）
    for (const p of v.pulses) {
      const ring = rings[p.lane || 0] || rings[0];
      const k = (v.wall - p.born) / (p.big ? CONFIG.fx.rippleMs : 350);
      if (k < 0 || k > 1) continue;
      for (let n = 0; n < (p.big ? 2 : 1); n++) {
        const kk = k - n * 0.2;
        if (kk < 0) continue;
        g.globalAlpha = (1 - kk) * 0.8;
        g.strokeStyle = p.color;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(ring.x, ring.y, ring.r * (1 + kk * (p.big ? 1.1 : 0.5)), 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    glow('transparent', 0);
    // 粒子
    for (const p of v.particles) {
      const ring = rings[p.lane || 0] || rings[0];
      const k = (v.wall - p.born) / p.life;
      if (k < 0 || k > 1) continue;
      const d = ring.r + p.speed * u * k;
      g.globalAlpha = (1 - k) * 0.9;
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(ring.x + Math.cos(p.angle) * d, ring.y + Math.sin(p.angle) * d, u * 0.008 * (1 - k * 0.5), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    const { session, song } = v;
    if (session && song) {
      const approach = CONFIG.timing.approachSec;
      const size = u * 0.032;
      // 光（ノーツ）。位置は曲の時刻から直接決める: リングに重なる瞬間が判定の時刻。
      for (let i = 0; i < song.notes.length; i++) {
        const n = song.notes[i];
        const st = session.noteStates[i];
        if (st && st !== 'MISS') continue; // 命中済みは消える
        const dt = n.time - v.songTime;
        if (dt > approach) break;
        const missed = st === 'MISS';
        if (dt < -0.4) continue;
        const ring = rings[n.lane || 0] || rings[0];
        const r = Math.max(ring.r * 0.25, ring.r + (layout.spawnR - ring.r) * (dt / approach));
        // 1リング: あらゆる方向から。2リング: 上から（指で隠れにくい）
        const ang = two
          ? -Math.PI / 2 + (frac(n.id * 0.618034) - 0.5) * 0.6
          : n.id * 2.399963 + (song.seed % 360) * 0.0174533;
        const x = ring.x + Math.cos(ang) * r;
        const y = ring.y + Math.sin(ang) * r;
        const fadeIn = Math.min(1, (approach - dt) / 0.25);
        const fadeOut = dt < 0 ? Math.max(0, 1 + dt / 0.4) : 1;
        g.globalAlpha = fadeIn * fadeOut * (missed ? 0.5 : 1);
        const color = missed ? JUDGE_COLOR.MISS : NEON[n.id % NEON.length];
        g.fillStyle = color;
        glow(color, 14);
        g.beginPath();
        const kind = n.id % 3;
        if (kind === 0) g.arc(x, y, size, 0, Math.PI * 2);
        else if (kind === 1) g.rect(x - size, y - size, size * 2, size * 2);
        else {
          g.moveTo(x, y - size * 1.2);
          g.lineTo(x + size * 1.1, y + size * 0.9);
          g.lineTo(x - size * 1.1, y + size * 0.9);
          g.closePath();
        }
        g.fill();
        glow('transparent', 0);
        g.globalAlpha = 1;
      }

      // HUD
      text(String(session.score), cx, u * 0.12, u * 0.09, '#fff');
      if (session.combo > 1) {
        const comboY = two ? H * 0.2 : cy - ringR * 2.4;
        text(`${session.combo}`, cx, comboY, u * 0.08, '#ff3df2');
        text('COMBO', cx, comboY + u * 0.06, u * 0.032, '#9b5cff');
      }
      for (let i = 0; i < CONFIG.life.maxMiss; i++) {
        const lost = i < session.misses;
        g.strokeStyle = lost ? JUDGE_COLOR.MISS : '#3a7bff';
        g.fillStyle = JUDGE_COLOR.MISS;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(u * 0.07 + i * u * 0.06, u * 0.07, u * 0.02, 0, Math.PI * 2);
        if (lost) g.fill();
        else g.stroke();
      }
      const prog = Math.min(1, Math.max(0, v.songTime / song.duration));
      g.fillStyle = '#9b5cff';
      g.fillRect(0, 0, W * prog, 3);
      if (v.songTime < song.playStart && v.phase === 'playing') {
        const readyY = two ? H * 0.36 : cy + ringR * 2.1;
        text('READY', cx, readyY, u * 0.06, '#19f3ff', 'center', 0.5 + 0.5 * Math.sin(v.wall / 120));
      }
    }

    // 鳴っている楽器の層（下部の4つの印）
    if (session) {
      const act = new Set(session.energy.activeLayers());
      CONFIG.energy.layers.forEach((l, i) => {
        const on = act.has(l.id);
        g.fillStyle = on ? NEON[i % NEON.length] : '#222a44';
        glow(on ? NEON[i % NEON.length] : 'transparent', on ? 8 : 0);
        g.fillRect(cx + (i - 1.5) * u * 0.09 - u * 0.03, H - u * 0.05, u * 0.06, u * 0.012);
      });
      glow('transparent', 0);
    }

    // コンボの節目
    for (const p of v.banners) {
      const k = (v.wall - p.born) / CONFIG.fx.milestoneMs;
      if (k < 0 || k > 1) continue;
      const scale = 1 + 0.25 * Math.max(0, 1 - k * 4);
      glow('#ff3df2', 20);
      text(`${p.combo} COMBO`, cx, two ? H * 0.3 : cy - ringR * 3.6, u * 0.085 * scale, '#fff', 'center', Math.min(1, (1 - k) * 2));
      glow('transparent', 0);
    }

    // 判定の表示（2リングでは、指で隠れないようリングの上に出す）
    for (const p of v.popups) {
      const k = (v.wall - p.born) / 650;
      if (k < 0 || k > 1) continue;
      const ring = rings[p.lane || 0] || rings[0];
      const x = two ? ring.x : cx;
      const y = two ? ring.y - ring.r * 1.7 - k * u * 0.04 : cy + ringR * 1.7 - k * u * 0.04;
      text(p.text, x, y, u * 0.06, p.color, 'center', 1 - k * k);
      if (p.sub) text(p.sub, x, y + u * 0.05, u * 0.032, p.color, 'center', (1 - k) * 0.9);
    }
  }

  /** 入力の当たり判定用に、いまの画面サイズでのリング配置を返す */
  const layoutFor = (rings) => ringLayout(W, H, rings);

  return { resize, draw, layoutFor };
}

export { JUDGE_COLOR };
