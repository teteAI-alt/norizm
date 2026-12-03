# NORIZM 開発メモ（Claude Code 向け）

仕様の正は `README.md`。ここには、実装の方針と作業の約束だけを書く。

## 技術構成

- ブラウザゲーム。HTML + CSS + JavaScript（ES Modules）。描画は Canvas、音は Web Audio API。
- **ビルド不要・依存パッケージなし**。`npm install` は要らない（Node 20 以上）。
- 外部への通信をしない（フォント・音源・画像も外部から読まない）。音と曲はすべてプログラムで生成する。

## ディレクトリ構成

```
index.html / style.css      画面（タイトル・ゲームオーバー・一時停止はDOMのオーバーレイ、ゲームはCanvas）
src/config.js               調整用の数値はすべてここ（判定の幅・配点・テンポ・密度・間隔・時間）
src/core/                   描画・音・DOM・時計に依存しない純粋な処理（テスト対象）
  rng.js                    種からの決定的な乱数（Math.random は使わない）
  judge.js                  判定（境目・二重判定の防止・見逃し）
  score.js                  配点とコンボ倍率
  difficulty.js             難易度の曲線（テンポ・段階・変化量）
  music.js                  音階・コード進行・リズムの型（データ）
  composer.js               種 → 曲と譜面
  fairness.js               公平な譜面の検査（テストから使う）
  session.js                1プレイの進行（スコア・コンボ・MISS・終了）
  records.js                保存データの形・検証・最高記録の更新
src/audio.js                Web Audio: 音の合成と曲の時計
src/render.js               Canvas描画（状態を読むだけ）
src/platform.js             「将来の公開に備えて」の処理の窓口（下記）
src/main.js                 画面の進行・入力・描画ループ（配線のみ）
test/*.test.js              自動テスト（node:test）
scripts/serve.mjs           ローカル確認用の静的サーバー
```

## 起動方法

```bash
npm start            # http://127.0.0.1:8080/ （PORT=3000 npm start でポート変更）
```

- ES Modules を使うので `file://` では開けない。必ず上のサーバー経由で開く。
- `?seed=12345` で最初の1曲の種を固定できる（ゲームオーバー画面の SEED と同じ値を入れると同じ曲）。
- `?debug=1` で `window.__norizm`（状態・曲・オーディオの時計）を公開する。動作確認用。

## テストの実行方法

```bash
npm test             # node --test。test/ 以下をすべて実行
```

コードを変えたら必ず通すこと。PRの前にも通す。

## 設計の規約

1. **時刻の基準は Web Audio の時計（`AudioContext.currentTime`）だけ。**
   光の位置・鳴る音・判定は、すべて「曲の時刻 = audio.now() - songStart」から決める。
   `performance.now` や `Date.now` を、曲の進行や判定に使わない（演出の寿命など見た目だけなら可）。
2. **判定はタップした時刻で行う。** 入力イベントの `timeStamp` をオーディオの時計に換算して `session.tap(t)` に渡す
   （`audio.timeAtEvent`）。描画フレームのタイミングは判定に影響させない。
3. **`src/core/` は描画・音・DOM・`window` を import しない。** ここだけで完結し、Node で単体テストできる状態を保つ。
   乱数は `core/rng.js` の種付き乱数だけを使う。同じ種から同じ曲・譜面ができること（テストで確認）。
4. **調整用の数値は `src/config.js` に集約する。** 他のファイルに判定幅・配点・テンポ・間隔などの数値を直書きしない。
   （描画の見た目の寸法や、音色の細かい値はこの限りでない。）
5. **「将来の公開に備えて」の処理は `src/platform.js` に集約する。** 起動準備の通知・一時停止と再開・
   音声のオンとオフ・セーブデータの読み書き・スコアの記録。他のファイルから `localStorage` や
   `visibilitychange` を直接触らない。公開時はこのファイルだけを Playables SDK に差し替える。
6. **公平な譜面の条件**（`core/fairness.js` とテストで検査）: 光の最低間隔、出現が曲の開始より前にならない、
   テンポの急変なし、密度の急上昇なし、難易度の段階が戻らない、光の音が音階の中にある。
   曲や譜面の生成を変えたら、`npm test` の公平性テストが通ること。
7. 光は1つ1つが曲のメロディの1音に対応し、タップ成功でその音が鳴る。MISSでは鳴らない。
8. 見た目は仮の図形（STEP 1/2）。ネオンの演出・楽器の層の盛り上がりは STEP 3。
9. 外部素材を使うときは `CREDITS.md` にライセンスを記録する。既存の曲・名称・効果音はコピーしない。

## 進捗

- STEP 1（基本のゲーム）・STEP 2（曲と譜面の生成）: 実装済み。詳細は PR の説明を参照。
- STEP 3（演出とサウンド）・STEP 4（調整とテスト）: 未実装。
