# Perception to Intelligibility Network（04）

音の聞き分け（知覚）と、人間の聞き手に実際どう伝わったか（理解可能性）を接続する MVP。
要件定義: `../04_Perception-to-Intelligibility-Network.md`
データ正本: `../教材データ等/04/`（`README.md` にスキーマ、`audio/README.md` に録音仕様）

## 開発

```bash
npm install
npm run dev    # http://localhost:5173
npm run build
```

外部API・DBなしのフロントエンド単体で動く。永続化は localStorage の append-only イベントログ。

## データ

`vite.config.js` の alias `@data` が `../教材データ等/04` を**直参照**する。
`src/` にデータJSONを置いてはならない。

音声（60本）は**まだ配置されていない**。`教材データ等/04/audio/README.md` の仕様どおりに録音して
同フォルダへ置くと自動的に再生が有効になる。**1本も無くてもアプリは完全に動く**
（再生ボタンが disabled になり「音声ファイル未配置」と理由が表示されるだけ）。

## 設計上の要点

| 要件 | 実装 |
|---|---|
| FR-04-008 聞き手に正解を出さない | `components/StudentListen.jsx`。候補は意図語＋対立候補をキー昇順で並べ、初期選択・強調・並び順のいずれからも意図語が分からない |
| FR-04-003 確信度は1〜4の整数 | `components/ui.jsx` の `ConfidencePicker`。0〜100スライダーは使わない |
| FR-04-004 初答は上書き不可 | `lib/store.js` の append-only ログ ＋ `lib/session.js` の projection が先勝ちで固定。訂正は version を上げた別レコード |
| FR-04-007 意図語は録音開始後に変更不可 | `components/StudentSpeak.jsx`。`speaking.intent_locked` を先勝ちで固定 |
| FR-04-006 / 011 聞き手割当 | `lib/assign.js`。初回 `{+1,+4,+7}` / 再発話 `{+17,+20,+23}` で聞き手集合が交わらない |
| FR-04-009 発音採点をしない | 表示するのは「3人中何人に何と伝わったか」だけ。ネイティブらしさ指標は算出しない |
| §12 匿名化 | `lib/aggregate.js` の `MIN_CELL = 5`。混同マップ・校正・条件別のすべてで5人未満のセルを伏せる |
| FR-04-016 音声の保持 | `lib/transfer.js` の `expiresAt` / `retentionState`。7日既定・14日上限、教員の即時削除 |
| C3 フェーズゲート | `lib/session.js` の `viewGate()` 1か所で判定し、サイドナビ・ボトムタブ・本文が同じ結果を使う |
| C11 タイマー | `lib/useElapsed.js`。開始時刻からの実経過を算出するので背面タブでもずれない。60秒以上も正しく表示 |

## ディレクトリ

```
src/
  App.jsx                     シェル・ナビ・データ結合（本人 + モック39人 = 40人）
  lib/
    store.js                  localStorage append-only イベントログ
    session.js                フェーズ定義・projection・viewGate
    aggregate.js              決定論的集計（純関数）
    assign.js                 聞き手割当・本人分の回答再現
    audio.js                  音声解決（未配置でも動く）・録音
    transfer.js               遅延転移・音声保持期限
    useElapsed.js             タイマー
  components/
    ui.jsx                    Head / Metric / ConfidencePicker / BarChart / ConfusionTable
    AudioPlayer.jsx           再生と速度 0.75/1.0/1.25。未配置時は理由を表示して停止
    TeacherViews.jsx          概要 / 授業進行 / 混同マップ / 確認キュー / 音声管理
    StudentPerception.jsx     知覚の構造化入力と訂正（別版）
    StudentSpeak.jsx          意図固定 → 録音 → 提出、再発話の修正方略
    StudentListen.jsx         聞き手回答（正解を出さない）
    StudentViews.jsx          結果 / 紙で再統合 / 学びの記録 / 音声データ
```
