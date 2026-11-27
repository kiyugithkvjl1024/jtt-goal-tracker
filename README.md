# jtt-goal-tracker（名称未定）

JiraTimeTracker（JTT）と連携する、目標・振り返りのための別ツール（デスクトップアプリ）の設計資料一式です。
目的が違うため JTT 本体とは分けた独立ツールとし、JTT とはファイル経由の連携と、認証・接続設定の読み取り参照（正は JTT 側が単一所有）でつながります。インストールは JTT と新ツールを一括で行える形を要件としています。

## 資料

- [要件定義書](docs/requirements.md) — 何を作るか（F1〜F9、設計原則、送信範囲、β要素を含む確定版）
- [詳細設計書](docs/detailed-design.md) — モジュール構成、データ形式（goals／daily／weekly／停止通知JSONL／config）、連携インターフェース、Copilot CLI 呼び出し、エラー処理
- [テスト設計書](docs/test-design.md) — 要件項目とテストケースのトレーサビリティ表（要件ID → 設計箇所 → テストケースID）
- [自動テスト](tests/) — Vitest 前提の自動テスト雛形（モック・フィクスチャ付き。仕様を固定するためのテスト）
- [Sonnet 実装ガイド](docs/implementation-guide-sonnet.md) — 会社環境で GitHub Copilot（Sonnet）が実装するための手順・前提・裁量範囲

## 実装について

- 実装は GitHub Copilot（Sonnet）を想定し、設計判断が要らない粒度まで事前に設計しています
- 実装の最初のステップは、JTT の実コードと設計の前提を照合することです（ガイドのステップ0）
- 紹介ページ（LPポスター＋要件定義）はこちら: https://muse.ai/s/lp-yao-jian-ding-yi-xnw6xn4xzxqxwxmi7/eVfoor2zXNnH1PRbIsBYg9t0moW5NRwt-4QGSxm6Hgo
