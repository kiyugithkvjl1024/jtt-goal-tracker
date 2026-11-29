# TC-AGT-04 止まっている目標の表示

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-04（手順1 の画面の表示。手順2 の設定の効き方は画面でも1回確かめる） |
| 自動テストに移した部分 | TC-STL-03：config の `stalledGoalDays`（既定5・30）で判定期間が変わり、30 なら G2 が止まっていない扱いになる。判定は既存の TC-STL-01・02、文言・色は TC-PRM-02・TC-STA-03・04 |
| 要件ID | REQ-F2-06, REQ-3.3-03 |
| 段階 | α・S13 の後 |
| 証拠 | `evidence/<実施日>/TC-AGT-04/` |

## 前提

- TC-AGT-01 と同じ（G2 は直近5営業日に記録がなく、6営業日前に記録がある）。

## 手順

1. 朝の画面を開く。④の区画（見出し「しばらく記録がない目標」から区画の終わりまで）の文字と、区画の中の `input`・`textarea`・`button`・`select` の数を `01-section.json` に保存する。④の区画の要素ごとの色を `styles(win, '<④の区画のセレクタ> *')` で `01-styles.json` に保存する。スクリーンショット `01-stalled.png`。
2. 朝の画面を閉じ、config の `stalledGoalDays` を 30 にして、朝の画面を開き直す。④の区画の文字を `02-section.txt` に保存する。スクリーンショット `02-days30.png`。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 事実の1行だけ | `01-section.json` の文字（見出しを除く） | ちょうど1行で `G2 テスト自動化を広げる はしばらく記録がありません` |
| 2 | 理由を尋ねない | `01-section.json` の要素の数と文字 | 入力欄・ボタン・選択肢が0個。「理由」「なぜ」「どうして」を含まない |
| 3 | 赤系の色を使わない | `01-styles.json` の `color`・`background` | 色相 340°〜20° で彩度 20% 以上の色がない（tests/static/source.test.ts の判定と同じ） |
| 4 | 設定の日数が効く | `02-section.txt` | G2 の行がない |

## 証拠

`01-section.json`、`01-styles.json`、`01-stalled.png`、`02-section.txt`、`02-days30.png`、`result.json`。

## 後片付け

`stalledGoalDays` を元に戻し、README §6 の後片付けをする。
