// 画面の進行・入力・描画ループ。判定やスコアの計算は core/ に任せ、ここは配線だけを行う。
import { CONFIG } from './config.js';
import { generateSong } from './core/composer.js';
import { Session } from './core/session.js';
import { applyResult } from './core/records.js';
import { createAudio } from './audio.js';
import { createRenderer, JUDGE_COLOR } from './render.js';
import { platform } from './platform.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const audio = createAudio({ enabled: platform.audio.isEnabled() });
platform.audio.onChange((on) => audio.setEnabled(on));
const renderer = createRenderer($('cv'));

// phase: title | starting | playing | paused | over
let phase = 'title';
let song = null;
let session = null;
let songStart = 0; // 曲の時刻0に当たる、オーディオの時計の値
let overAt = 0;
let firstSeed = params.has('seed') ? params.get('seed') : null; // ?seed=… は最初の1曲だけ
let resumeToken = 0;
const popups = [];
const pulses = [];

const randomSeed = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0];
};

const songTime = () => audio.now() - songStart;
const show = (id, on) => $(id).classList.toggle('hidden', !on);

// ---------- 画面 ----------
function refreshTitle() {
  $('best').textContent = platform.save.get().bestScore;
  $('sound').textContent = `SOUND: ${platform.audio.isEnabled() ? 'ON' : 'OFF'}`;
}

async function startGame() {
  if (phase !== 'title' && phase !== 'over') return;
  phase = 'starting';
  show('title', false);
  show('over', false);
  await audio.unlock(); // 最初のタップの中で音を有効にする
  const seed = firstSeed ?? randomSeed();
  firstSeed = null;
  song = generateSong(seed);
  session = new Session(song, CONFIG);
  popups.length = 0;
  pulses.length = 0;
  songStart = audio.now() + CONFIG.timing.startDelaySec;
  audio.startSong(song, songStart);
  phase = 'playing';
}

function finish() {
  audio.stopSong();
  phase = 'over';
  overAt = performance.now();
  const result = { score: session.score, maxCombo: session.maxCombo };
  const { save, newBest } = applyResult(platform.save.get(), result);
  platform.save.update(save);
  platform.postScore(result.score);
  $('over-title').textContent = session.state === 'cleared' ? 'CLEAR!' : 'GAME OVER';
  $('over-score').textContent = session.score;
  $('over-best').textContent = save.bestScore;
  $('over-combo').textContent = session.maxCombo;
  $('c-perfect').textContent = session.counts.PERFECT;
  $('c-great').textContent = session.counts.GREAT;
  $('c-good').textContent = session.counts.GOOD;
  $('c-miss').textContent = session.counts.MISS;
  $('over-seed').textContent = `SEED ${song.seed}`;
  show('new-best', newBest);
  show('over', true);
  $('retry').classList.add('locked');
  setTimeout(() => $('retry').classList.remove('locked'), CONFIG.timing.retryLockMs);
  refreshTitle();
}

// ---------- 入力 ----------
function onTap(eventTimeStamp) {
  if (phase !== 'playing') return;
  // タップした時刻をオーディオの時計に換算して判定する（描画のタイミングは関係しない）
  const t = audio.timeAtEvent(eventTimeStamp) - songStart - platform.save.get().calibrationMs / 1000;
  const r = session.tap(t);
  const wall = performance.now();
  if (!r) {
    pulses.push({ born: wall, color: '#3a7bff' });
    return;
  }
  audio.playLead(r.note.midi); // 成功した光の音だけが鳴る
  const color = JUDGE_COLOR[r.judgement];
  pulses.push({ born: wall, color });
  popups.push({
    born: wall,
    text: r.judgement,
    color,
    sub: r.judgement === 'PERFECT' ? '' : r.delta < 0 ? 'EARLY' : 'LATE',
  });
  if (popups.length > 8) popups.shift();
}

function onRetryInput() {
  if (phase === 'over' && performance.now() - overAt >= CONFIG.timing.retryLockMs) startGame();
}

const stage = $('stage');
stage.addEventListener(
  'pointerdown',
  (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    if (phase === 'playing') onTap(e.timeStamp);
    else if (phase === 'over') onRetryInput();
  },
  { passive: false },
);
for (const ev of ['contextmenu', 'gesturestart', 'dblclick']) {
  stage.addEventListener(ev, (e) => e.preventDefault());
}
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat) return;
  e.preventDefault();
  if (phase === 'playing') onTap(e.timeStamp);
  else if (phase === 'over') onRetryInput();
  else if (phase === 'title') startGame();
});
$('play').addEventListener('click', startGame);
$('sound').addEventListener('click', () => {
  platform.audio.setEnabled(!platform.audio.isEnabled());
  refreshTitle();
});

// ---------- 一時停止と再開（タブが隠れたら止め、戻ったら短いカウントのあとで再開） ----------
platform.lifecycle.onPause(() => {
  resumeToken++; // カウント中だったら取り消す
  if (phase === 'playing' || phase === 'paused') {
    phase = 'paused';
    audio.suspend(); // 時計ごと止まるので、光・音・判定が一緒に止まる
    $('pause-text').textContent = 'PAUSED';
    show('pause', true);
  }
});
platform.lifecycle.onResume(async () => {
  if (phase !== 'paused') return;
  const token = ++resumeToken;
  for (let n = CONFIG.timing.resumeCountdownSec; n >= 1; n--) {
    $('pause-text').textContent = String(n);
    await new Promise((r) => setTimeout(r, 1000));
    if (token !== resumeToken) return;
  }
  await audio.resume();
  if (token !== resumeToken) return;
  show('pause', false);
  phase = 'playing';
});

// ---------- 描画ループ ----------
function frame() {
  requestAnimationFrame(frame);
  const wall = performance.now();
  const t = phase === 'playing' || phase === 'paused' || phase === 'over' ? songTime() : 0;
  if (phase === 'playing') {
    for (const e of session.update(t)) {
      if (e.type === 'miss') {
        popups.push({ born: wall, text: 'MISS', color: JUDGE_COLOR.MISS, sub: '' });
      } else if (e.type === 'over' || e.type === 'clear') {
        finish();
      }
    }
  }
  renderer.draw({ phase, songTime: t, song, session, popups, pulses, wall });
}

new ResizeObserver(() => renderer.resize()).observe($('cv'));
renderer.resize();
refreshTitle();
requestAnimationFrame(frame);
platform.notifyReady();

// 動作確認用（?debug=1 のときだけ公開）
if (params.has('debug')) {
  window.__norizm = {
    get phase() {
      return phase;
    },
    get session() {
      return session;
    },
    get song() {
      return song;
    },
    songTime,
    audio,
  };
}
