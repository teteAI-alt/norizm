// 画面の進行・入力・描画ループ。判定やスコアの計算は core/ に任せ、ここは配線だけを行う。
import { CONFIG } from './config.js';
import { generateSong } from './core/composer.js';
import { Session } from './core/session.js';
import { applyResult, bestKeys } from './core/records.js';
import { hitRing } from './core/layout.js';
import { unlockedRings, nextUnlock, newlyUnlocked } from './core/unlocks.js';
import { milestoneAt } from './core/layers.js';
import { beatPhase, beatPulse } from './core/beat.js';
import { estimateOffset, clampOffset } from './core/calibration.js';
import { createAudio } from './audio.js';
import { createRenderer, JUDGE_COLOR } from './render.js';
import { platform } from './platform.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const audio = createAudio({ enabled: platform.audio.isEnabled() });
platform.audio.onChange((on) => audio.setEnabled(on));
const renderer = createRenderer($('cv'));

// phase: title | calibrating | starting | playing | paused | over
let phase = 'title';
let song = null;
let session = null;
let songStart = 0; // 曲の時刻0に当たる、オーディオの時計の値
let overAt = 0;
let firstSeed = params.has('seed') ? params.get('seed') : null; // ?seed=… は最初の1曲だけ
let resumeToken = 0;
const popups = [];
const pulses = [];
const particles = [];
const banners = [];
let layerKey = '';
let rings = platform.save.get().rings; // 遊んでいるモード（1リング / 2リング）。タイトルの切り替えにも追従する
const tapStamps = [0, 0]; // リングごとの最後にタップした時刻（見た目用）
let calib = null; // {clicks, taps, endAt, done}

const randomSeed = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0];
};

const songTime = () => audio.now() - songStart;
const show = (id, on) => $(id).classList.toggle('hidden', !on);

// ---------- 画面 ----------
function refreshTitle() {
  const sv = platform.save.get();
  $('best').textContent = sv[bestKeys(sv.rings)[0]];
  const n = unlockedRings(sv);
  const next = nextUnlock(sv);
  $('unlock').textContent = `RINGS ${'●'.repeat(n)}${'○'.repeat(CONFIG.unlocks.ringScores.length - n)}${next ? `  次: ${next.toLocaleString()}点` : '  すべて解放'}`;
  $('mode').textContent = `MODE: ${sv.rings} RING${sv.rings === 2 ? 'S' : ''}`;
  $('sound').textContent = `SOUND: ${platform.audio.isEnabled() ? 'ON' : 'OFF'}`;
  $('calib-open').textContent = `TIMING: ${fmtMs(platform.save.get().calibrationMs)}`;
}
const fmtMs = (ms) => `${ms > 0 ? '+' : ''}${ms}ms`;

// ---------- タイミング補正 ----------
const C = CONFIG.calibration;
function setCalibValue(ms) {
  const v = clampOffset(ms);
  platform.save.update({ calibrationMs: v });
  $('calib-value').textContent = fmtMs(v);
}

function beginCalibRun() {
  const start = audio.now() + 0.8;
  const clicks = audio.startClicks(start, C.intervalSec, C.leadClicks + C.tapClicks, C.leadClicks);
  calib = { clicks, taps: [], endAt: clicks[clicks.length - 1] + 0.4, done: false };
  $('calib-msg').textContent = `クリックに合わせてタップ（最初の${C.leadClicks}回は練習）`;
}

async function openCalibration() {
  if (phase !== 'title') return;
  phase = 'calibrating';
  show('title', false);
  show('calib', true);
  await audio.unlock();
  audio.setEnabled(true); // 音がOFFでも、補正のあいだはクリックを鳴らす
  setCalibValue(platform.save.get().calibrationMs);
  beginCalibRun();
}

function closeCalibration() {
  if (phase !== 'calibrating') return;
  audio.stopClicks();
  audio.setEnabled(platform.audio.isEnabled());
  calib = null;
  phase = 'title';
  show('calib', false);
  show('title', true);
  refreshTitle();
}

function onCalibTap(eventTimeStamp) {
  if (!calib || calib.done) return;
  calib.taps.push(audio.timeAtEvent(eventTimeStamp));
  $('calib-msg').textContent = `TAP ${calib.taps.length}`;
}

function finishCalibRun() {
  calib.done = true;
  const r = estimateOffset(calib.taps, calib.clicks.slice(C.leadClicks), C);
  if (r) {
    setCalibValue(r.offsetMs);
    $('calib-msg').textContent = `測定結果: ${fmtMs(r.offsetMs)}（${r.used}回、ばらつき ±${r.spreadMs}ms）`;
  } else {
    $('calib-msg').textContent = 'うまく測れませんでした。もう一度（クリックに合わせて、一定のリズムで）';
  }
}

async function startGame() {
  if (phase !== 'title' && phase !== 'over') return;
  phase = 'starting';
  show('title', false);
  show('over', false);
  await audio.unlock(); // 最初のタップの中で音を有効にする
  const seed = firstSeed ?? randomSeed();
  firstSeed = null;
  rings = platform.save.get().rings;
  song = generateSong(seed, CONFIG, { rings });
  session = new Session(song, CONFIG);
  popups.length = 0;
  pulses.length = 0;
  particles.length = 0;
  banners.length = 0;
  layerKey = '';
  songStart = audio.now() + CONFIG.timing.startDelaySec;
  audio.startSong(song, songStart);
  phase = 'playing';
}

function finish() {
  audio.stopSong();
  phase = 'over';
  overAt = performance.now();
  const result = { score: session.score, maxCombo: session.maxCombo };
  const before = platform.save.get();
  const { save, newBest } = applyResult(before, result, rings);
  platform.save.update(save);
  const unlockedNow = newlyUnlocked(before, save);
  platform.postScore(result.score);
  $('over-title').textContent = session.state === 'cleared' ? 'CLEAR!' : 'GAME OVER';
  $('over-score').textContent = session.score;
  $('over-best').textContent = save[bestKeys(rings)[0]];
  $('over-combo').textContent = session.maxCombo;
  $('c-perfect').textContent = session.counts.PERFECT;
  $('c-great').textContent = session.counts.GREAT;
  $('c-good').textContent = session.counts.GOOD;
  $('c-miss').textContent = session.counts.MISS;
  $('over-seed').textContent = `SEED ${song.seed} · ${rings} RING${rings === 2 ? 'S' : ''}`;
  show('new-best', newBest);
  show('new-ring', unlockedNow > 0);
  show('over', true);
  $('retry').classList.add('locked');
  setTimeout(() => $('retry').classList.remove('locked'), CONFIG.timing.retryLockMs);
  refreshTitle();
}

// ---------- 入力 ----------
/** lane: タップしたリング(0=左,1=右)。1リングは省略（画面のどこでも）。 */
function onTap(eventTimeStamp, lane) {
  if (phase !== 'playing') return;
  // タップした時刻をオーディオの時計に換算して判定する（描画のタイミングは関係しない）
  const t = audio.timeAtEvent(eventTimeStamp) - songStart - platform.save.get().calibrationMs / 1000;
  const r = session.tap(t, lane);
  const wall = performance.now();
  tapStamps[lane || 0] = wall;
  if (!r) {
    pulses.push({ born: wall, color: '#3a7bff', lane });
    return;
  }
  audio.playLead(r.note.midi); // 成功した光の音だけが鳴る
  const color = JUDGE_COLOR[r.judgement];
  pulses.push({ born: wall, color, big: r.judgement === 'PERFECT', lane: r.note.lane });
  if (r.judgement === 'PERFECT') {
    for (let i = 0; i < CONFIG.fx.particlesPerfect; i++) {
      // 見た目だけの乱数（曲や譜面には影響しない）
      particles.push({ born: wall, lane: r.note.lane, angle: Math.random() * Math.PI * 2, speed: 0.1 + Math.random() * 0.25, life: 450 + Math.random() * 250, color });
    }
    while (particles.length > CONFIG.fx.maxParticles) particles.shift();
  }
  if (milestoneAt(r.combo)) banners.push({ born: wall, combo: r.combo });
  popups.push({
    born: wall,
    text: r.judgement,
    color,
    lane: r.note.lane,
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
    if (phase === 'playing') {
      if (rings === 2) {
        // 2リング: リングの中（の少し外まで）をタップ。それ以外は無視
        const rect = $('cv').getBoundingClientRect();
        const lane = hitRing(renderer.layoutFor(2), e.clientX - rect.left, e.clientY - rect.top);
        if (lane !== null) onTap(e.timeStamp, lane);
      } else onTap(e.timeStamp);
    } else if (phase === 'calibrating') onCalibTap(e.timeStamp);
    else if (phase === 'over') onRetryInput();
  },
  { passive: false },
);
for (const ev of ['contextmenu', 'gesturestart', 'dblclick']) {
  stage.addEventListener(ev, (e) => e.preventDefault());
}
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const keyLane = CONFIG.rings.keys.indexOf(e.code);
  if (keyLane >= 0 && phase === 'playing' && rings === 2) {
    onTap(e.timeStamp, keyLane); // PC: F=左リング、J=右リング
    return;
  }
  if (e.code !== 'Space') return;
  e.preventDefault();
  if (phase === 'playing') {
    if (rings === 1) onTap(e.timeStamp);
  }
  else if (phase === 'calibrating') onCalibTap(e.timeStamp);
  else if (phase === 'over') onRetryInput();
  else if (phase === 'title') startGame();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') e.preventDefault(); // フォーカス中のボタンがSpaceで押されないように
});
$('play').addEventListener('click', startGame);
$('mode').addEventListener('click', () => {
  rings = platform.save.update({ rings: platform.save.get().rings === 2 ? 1 : 2 }).rings;
  refreshTitle();
});
$('calib-open').addEventListener('click', openCalibration);
$('calib-done').addEventListener('click', closeCalibration);
$('calib-retry').addEventListener('click', beginCalibRun);
$('calib-minus').addEventListener('click', () => setCalibValue(platform.save.get().calibrationMs - C.stepMs));
$('calib-plus').addEventListener('click', () => setCalibValue(platform.save.get().calibrationMs + C.stepMs));
$('calib-reset').addEventListener('click', () => setCalibValue(C.defaultMs));
for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => b.blur());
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
        popups.push({ born: wall, text: 'MISS', color: JUDGE_COLOR.MISS, sub: '', lane: e.note.lane });
      } else if (e.type === 'over' || e.type === 'clear') {
        finish();
      }
    }
  }
  // 盛り上がり: エネルギーが変わって鳴らす層が増減したときだけ、音を切り替える
  if (session && phase === 'playing') {
    const key = session.energy.activeLayers().join(',');
    if (key !== layerKey) {
      layerKey = key;
      audio.setLayers(session.energy.activeLayers());
    }
  }
  const pulse = song && phase === 'playing' ? beatPulse(beatPhase(song, t)) : 0;
  const level = session ? session.energy.level() : 0;
  if (phase === 'calibrating' && calib) {
    const now = audio.now();
    $('calib-dot').classList.toggle('on', calib.clicks.some((c) => now >= c && now < c + 0.09));
    if (!calib.done && now > calib.endAt) finishCalibRun();
  }
  renderer.draw({ phase, rings, extraRings: unlockedRings(platform.save.get()), taps: tapStamps, songTime: t, song, session, popups, pulses, particles, banners, pulse, level, wall });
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
    get rings() {
      return rings;
    },
    layout: () => renderer.layoutFor(rings),
  };
}
