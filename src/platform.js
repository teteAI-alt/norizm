// 「将来の公開に備えて」の処理を1か所にまとめたもの。
// 今はブラウザ標準(localStorage / visibilitychange)で動かす。YouTube Playables で公開するときは、
// このファイルの中身だけを Playables SDK の呼び出しに差し替える（他のファイルは触らない）。
//   notifyReady  → ytgame.game.gameReady()（読み込み完了の通知）
//   lifecycle    → ytgame.system.onPause / onResume
//   audio        → ytgame.system.isAudioEnabled / onAudioEnabledChange
//   save         → ytgame.game.loadData / saveData
//   postScore    → ytgame.engagement.sendScore
import { CONFIG } from './config.js';
import { sanitizeSave } from './core/records.js';

let cache = null;
const audioListeners = new Set();

function readStorage() {
  try {
    const s = window.localStorage.getItem(CONFIG.storage.key);
    return s ? JSON.parse(s) : null;
  } catch {
    return null; // 保存できない環境でも遊べるようにする
  }
}

function writeStorage(data) {
  try {
    window.localStorage.setItem(CONFIG.storage.key, JSON.stringify(data));
  } catch {
    /* 保存できなくても続行 */
  }
}

export const platform = {
  /** 起動準備が整ったことの通知 */
  notifyReady() {},

  /** 一時停止と再開（今はタブの表示・非表示） */
  lifecycle: {
    onPause(cb) {
      document.addEventListener('visibilitychange', () => document.hidden && cb());
    },
    onResume(cb) {
      document.addEventListener('visibilitychange', () => !document.hidden && cb());
    },
  },

  /** 音声のオンとオフ */
  audio: {
    isEnabled: () => platform.save.get().audioEnabled,
    setEnabled(on) {
      platform.save.update({ audioEnabled: !!on });
      for (const cb of audioListeners) cb(!!on);
    },
    onChange: (cb) => audioListeners.add(cb),
  },

  /** セーブデータの読み書き */
  save: {
    get() {
      if (!cache) cache = sanitizeSave(readStorage());
      return cache;
    },
    update(patch) {
      cache = sanitizeSave({ ...platform.save.get(), ...patch });
      writeStorage(cache);
      return cache;
    },
  },

  /** スコアの記録 */
  postScore(_score) {},
};
