// Web Audio API: 音の合成と、曲全体の時計。
// ゲームの時刻の基準はここの AudioContext.currentTime。光の位置・鳴る音・判定はすべてこの時計に合わせる。
// すべての音はプログラムで合成する（外部の音源は使わない）。
import { CONFIG } from './config.js';

const LOOKAHEAD_SEC = 0.25; // 先読みして予約する時間
const PUMP_MS = 25;

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export function createAudio({ enabled = true } = {}) {
  let ctx = null;
  let master = null;
  let noise = null;
  let bus = null; // 曲ごとの出力。止めるときにまとめて消す
  let layerNodes = {}; // 楽器の層ごとの音量。drums以外は盛り上がりに応じて入り・抜ける
  let clickBus = null; // 補正用クリックの出力
  let cur = null; // いま発音中の音の出力先（層のノード）
  let song = null;
  let songStart = 0;
  let idx = 0;
  let timer = null;
  let isEnabled = enabled;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = isEnabled ? CONFIG.audio.masterGain : 0;
    master.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 0.5);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let x = 1;
    for (let i = 0; i < len; i++) {
      x = (x * 1664525 + 1013904223) >>> 0; // 音色用の固定ノイズ（ゲームの乱数とは無関係）
      d[i] = x / 2147483648 - 1;
    }
    return ctx;
  }

  const out = () => cur || bus || master;

  function tone({ type = 'sine', freq, t, dur, peak, attack = 0.005, filter, freqEnd }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur * 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      o.connect(f);
      node = f;
    }
    node.connect(g).connect(out());
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function hiss({ t, dur, peak, hp }) {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp;
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out());
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  const voices = {
    kick: (e, t) => tone({ freq: 140, freqEnd: 42, t, dur: 0.28, peak: 0.9 * e.vel, attack: 0.002 }),
    snare: (e, t) => {
      hiss({ t, dur: 0.16, peak: 0.35 * e.vel, hp: 1800 });
      tone({ type: 'triangle', freq: 210, t, dur: 0.1, peak: 0.25 * e.vel, attack: 0.002 });
    },
    arp: (e, t) => tone({ type: 'square', freq: hz(e.midi), t, dur: e.dur, peak: 0.045, attack: 0.004, filter: 4200 }),
    hat: (e, t) => hiss({ t, dur: 0.05, peak: 0.12 * e.vel, hp: 7500 }),
    bass: (e, t) => tone({ type: 'sawtooth', freq: hz(e.midi), t, dur: e.dur, peak: 0.28, attack: 0.01, filter: 380 }),
    chord: (e, t) => {
      for (const m of e.midis) {
        tone({ type: 'triangle', freq: hz(m), t, dur: e.dur, peak: 0.07, attack: 0.06, filter: 1800 });
      }
    },
  };

  /** プレイヤーが鳴らす音（光に対応したメロディの音） */
  function playLead(midi, when) {
    if (!ctx || ctx.state !== 'running') return;
    const t = when ?? ctx.currentTime;
    tone({ type: 'sawtooth', freq: hz(midi), t, dur: 0.42, peak: 0.2, attack: 0.004, filter: 3200 });
    tone({ type: 'square', freq: hz(midi) * 2.005, t, dur: 0.2, peak: 0.05, attack: 0.004, filter: 5000 });
  }

  function pump() {
    if (!song || !ctx) return;
    const horizon = ctx.currentTime + LOOKAHEAD_SEC;
    while (idx < song.backing.length) {
      const e = song.backing[idx];
      const t = songStart + e.time;
      if (t >= horizon) break;
      idx++;
      if (t >= ctx.currentTime - 0.03) {
        cur = layerNodes[e.layer] || null;
        voices[e.kind]?.(e, Math.max(t, ctx.currentTime));
        cur = null;
      }
    }
  }

  return {
    /** 最初のタップの中で呼ぶ（ブラウザの自動再生の制限）。 */
    async unlock() {
      const c = ensure();
      if (c && c.state !== 'running') {
        try {
          await c.resume();
        } catch {
          /* 音なしで続行 */
        }
      }
    },
    /** 曲の時計。AudioContext が使えない環境では performance.now で代用（音は出ない）。 */
    now: () => (ctx ? ctx.currentTime : performance.now() / 1000),
    hasAudio: () => !!ctx,
    /** イベントの発生時刻(performance.now 系)を、この時計の時刻に換算する。 */
    timeAtEvent(eventTimeStamp) {
      const age = Math.min(CONFIG.timing.inputMaxAgeMs, Math.max(0, performance.now() - eventTimeStamp));
      return this.now() - age / 1000;
    },
    startSong(newSong, startAt) {
      this.stopSong(0);
      song = newSong;
      songStart = startAt;
      idx = 0;
      if (ctx) {
        bus = ctx.createGain();
        bus.connect(master);
        layerNodes = {};
        for (const id of new Set(newSong.backing.map((e) => e.layer))) {
          const g = ctx.createGain();
          g.gain.value = id === 'drums' ? 1 : 0; // 最初は土台(drums)だけ
          g.connect(bus);
          layerNodes[id] = g;
        }
        timer = setInterval(pump, PUMP_MS);
        pump();
      }
    },
    stopSong(fadeSec = CONFIG.audio.songFadeSec) {
      if (timer) clearInterval(timer);
      timer = null;
      song = null;
      if (bus && ctx) {
        const old = bus;
        old.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.005, fadeSec / 4));
        setTimeout(() => old.disconnect(), (fadeSec + 0.5) * 1000);
      }
      bus = null;
    },
    /** 鳴らす層を切り替える（drums は常に鳴る）。予約済みの音は全層ぶんあるので、拍がずれずに入る。 */
    setLayers(active) {
      if (!ctx) return;
      const on = new Set(active);
      for (const [id, g] of Object.entries(layerNodes)) {
        g.gain.setTargetAtTime(id === 'drums' || on.has(id) ? 1 : 0, ctx.currentTime, CONFIG.energy.layerFadeSec / 3);
      }
    },
    playLead,
    /**
     * 補正用のクリックを予約して、その時刻（オーディオの時計）の配列を返す。
     * 最初の leadClicks 個は低い音（慣れるための測らないクリック）。
     */
    startClicks(startAt, intervalSec, count, leadClicks) {
      this.stopClicks();
      if (!ctx) return Array.from({ length: count }, (_, i) => startAt + i * intervalSec);
      clickBus = ctx.createGain();
      clickBus.connect(master);
      const times = [];
      for (let i = 0; i < count; i++) {
        const t = startAt + i * intervalSec;
        times.push(t);
        cur = clickBus;
        tone({ type: 'square', freq: i < leadClicks ? 660 : 1320, t, dur: 0.07, peak: 0.3, attack: 0.001 });
        cur = null;
      }
      return times;
    },
    stopClicks() {
      if (clickBus) clickBus.disconnect();
      clickBus = null;
    },
    suspend: () => (ctx && ctx.state === 'running' ? ctx.suspend() : Promise.resolve()),
    resume: () => (ctx && ctx.state === 'suspended' ? ctx.resume() : Promise.resolve()),
    setEnabled(on) {
      isEnabled = !!on;
      if (master) master.gain.setTargetAtTime(isEnabled ? CONFIG.audio.masterGain : 0, ctx.currentTime, 0.02);
    },
  };
}
