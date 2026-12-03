// Canvas描画。ゲームの状態は読むだけで、変えない。時刻は呼び出し側が渡す曲の時刻（オーディオの時計）。
// STEP 1/2 の見た目は仮の図形。ネオンの演出・波紋・拍に合わせた光は STEP 3。
import { CONFIG } from './config.js';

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

  /**
   * @param v {{phase:string, songTime:number, song?:object, session?:object, popups:object[], pulses:object[], wall:number}}
   */
  function draw(v) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const u = Math.min(W, H);
    const cx = W / 2;
    const cy = H * 0.5;
    const ringR = u * 0.16;
    const spawnR = u * 0.47;

    // リング
    g.lineWidth = Math.max(3, u * 0.012);
    g.strokeStyle = '#19f3ff';
    glow('#19f3ff', 18);
    g.beginPath();
    g.arc(cx, cy, ringR, 0, Math.PI * 2);
    g.stroke();
    for (const p of v.pulses) {
      const k = (v.wall - p.born) / 350;
      if (k < 0 || k > 1) continue;
      g.globalAlpha = (1 - k) * 0.8;
      g.strokeStyle = p.color;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(cx, cy, ringR * (1 + k * 0.5), 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    }
    glow('transparent', 0);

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
        const r = Math.max(ringR * 0.25, ringR + (spawnR - ringR) * (dt / approach));
        const ang = n.id * 2.399963 + (song.seed % 360) * 0.0174533;
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r;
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
        text(`${session.combo}`, cx, cy - ringR * 2.4, u * 0.08, '#ff3df2');
        text('COMBO', cx, cy - ringR * 2.4 + u * 0.06, u * 0.032, '#9b5cff');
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
        text('READY', cx, cy + ringR * 2.1, u * 0.06, '#19f3ff', 'center', 0.5 + 0.5 * Math.sin(v.wall / 120));
      }
    }

    // 判定の表示
    for (const p of v.popups) {
      const k = (v.wall - p.born) / 650;
      if (k < 0 || k > 1) continue;
      const y = cy + ringR * 1.7 - k * u * 0.04;
      text(p.text, cx, y, u * 0.06, p.color, 'center', 1 - k * k);
      if (p.sub) text(p.sub, cx, y + u * 0.05, u * 0.032, p.color, 'center', (1 - k) * 0.9);
    }
  }

  return { resize, draw };
}

export { JUDGE_COLOR };
