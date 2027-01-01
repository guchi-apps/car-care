# 仕様書 実装進捗（Car Care）

> **他 Agent 向け:** 本ファイルが仕様書（Discord通知機能追加版）に対する実装状況の正本です。  
> 機能追加・デプロイ完了時は **必ず本ファイルを更新** してください。  
> **最終更新:** 2026-12-31

## ステータス凡例

| 記号 | 意味 |
|------|------|
| ✅ | 完了 |
| ⚠️ | 一部のみ / 基盤のみ / 未検証 |
| ❌ | 未実装 |
| 🚫 | 対象外（意図的に未着手） |

## 全体進捗

**仕様書の要件は実装済みで、本番（VPS）で稼働中** — 認証・DB スキーマ・車両管理・給油記録・メンテ UI・PWA・家計簿連携は完了し、`main` マージ時の GitHub Actions デプロイ（2026-06-21 の v1.0.0 以降）で継続的にリリースしている。

```
[██████████████████████████████] 100%
```

最新のリリースバージョンは `package.json` と [GitHub Releases](https://github.com/guchi-apps/car-care/releases) が正。本ファイルには書かない（書くとリリースのたびにずれる）。残っているのは、仕様書の機能ではなく整理・改善の類（下の「次の推奨タスク」と GitHub Issues）。

| レイヤー | 状態 |
|----------|------|
| 認証（Supabase Auth）・proxy | ✅ |
| DB スキーマ（Prisma） | ✅ |
| ローカル開発環境（`.env.local`、1Password 不要） | ✅ |
| PWA | ✅ |
| 給油 UI | ✅ |
| メンテ・車両 UI | ✅ |
| 本番 VPS / CI/CD 運用 | ✅ 稼働中（`main` マージで自動デプロイ） |

---

## 2. システム要件 & アーキテクチャ

### 2.1 テクニカルスタック

| 項目 | 状態 | 実装場所 / 備考 |
|------|------|----------------|
| Next.js App Router + TypeScript + Tailwind | ✅ | プロジェクト全体 |
| MySQL + Prisma | ✅ | `prisma/schema.prisma`, `prisma/migrations/` |
| Supabase Auth（Google） | ✅ | `src/lib/supabase/`, `src/app/auth/`, `src/proxy.ts`（本番 / 開発で別 Supabase プロジェクト。開発用は `.env.local`）（#27） |
| 許可 Google アカウント判定 | ✅ | `src/lib/access/`（StatusHub の共通アクセス設定の判定API。`src/instrumentation.ts` がハートビート）（#27・#237） |
| WebAuthn / Passkey | 🚫 | Supabase Auth 移行に伴い廃止（#27）。`authenticators` テーブルは切り戻し用に残置 |
| PWA | ✅ | `public/manifest.json`, `public/sw.js`, `public/icons/`, `app-bottom-nav.tsx`, `app-page.tsx` |
| アプリアイコン | ✅ | `scripts/icon.template.svg` が原本。`npm run generate:icons` で `public/icons/*` と `src/app/favicon.ico` を書き出す（#132） |
| 起動中のローディング画面（PWA） | ✅ | `src/components/app-splash.tsx`, `src/app/globals.css`（`display-mode: standalone` のときだけ表示）（#132） |
| pm2 | ✅ | `ecosystem.config.js`（本番 PORT 3104 既定） |
| GitHub Actions → VPS SSH デプロイ | ✅ | `.github/workflows/deploy.yml`。`main` への push で本番へ反映済み（稼働中）。失敗時の再試行は `deploy-retry.yml` |

### 2.2 データモデル

| テーブル | Prisma | マイグレーション | API/UI |
|----------|--------|------------------|--------|
| `users` | ✅ | ✅ `20250621000000_init`, `20250624000000_user_supabase_user_id` | 認証のみ。`supabase_user_id` で Supabase ユーザーと紐付け（#27） |
| `accounts` | ✅ | ✅ | 旧 NextAuth 用（#27 で未使用。DROP は別 Issue） |
| `sessions` | ✅ | ✅ | 旧 NextAuth 用（#27 で未使用。DROP は別 Issue） |
| `verification_tokens` | ✅ | ✅ | 旧 NextAuth 用（#27 で未使用。DROP は別 Issue） |
| `authenticators` | ✅ | ✅ | 旧 Passkey 用（#27 で未使用。DROP は別 Issue） |
| `vehicles` | ✅ | ✅ | ✅ CRUD (`/vehicles`) |
| `maintenance_categories` | ✅ | ✅ | ✅ 設定画面 CRUD |
| `maintenance_logs` | ✅ | ✅ | ✅ CRUD + 一覧 (`/maintenance`) |
| `fuel_logs` | ✅ | ✅ | ✅ CRUD + ダッシュボード (`/fuel`) |
| `gas_station_brands` | ✅ | ✅ | ✅ 設定画面 CRUD |
| `registered_gas_stations` | ✅ | ✅ `20250621260000` | ✅ 設定画面 CRUD・給油フォーム連携 |
| `kakeibo_settings` | ✅ | ✅ `20260819000000_zaim_connection` / `20260906000000_kakeibo_send_to_asset_manager` / `20260906100000_kakeibo_settings_cleanup` | ✅ 設定画面の「家計簿連携」（ユーザーごとに1件）。Prisma のモデル名は `KakeiboSetting`。旧名 `zaim_connections`・OAuth 時代の列は #146 で整理（#26・#141・#146） |

---

## 3. 機能要件

### ① 認証

| 要件 | 状態 | 備考 |
|------|------|------|
| Google ログイン | ✅ | Supabase Auth 経由（#27）。`/auth/signin` → Google → `/auth/callback` |
| 許可外 Google アカウントの拒否 | ✅ | StatusHub の判定API（#237）。ログイン済みの利用者にも毎リクエスト（30 秒キャッシュ）で効く。拒否時は users を作らず、このアプリのセッションも破棄（#27）。破棄は `local` scope で他アプリのセッションは失効させない（#169） |
| パスキー登録 → 2回目以降顔認証ログイン | 🚫 | Supabase Auth 移行に伴い廃止（#27） |
| 共通ログイン（SSO） | ⚠️ | 実装済みで既定は無効（`SSO_ENABLED=1` で有効。#488）。実際の Google と実機では未確認。[`sso.md`](./sso.md) |
| 未ログイン時の認証ガード | ✅ | `src/proxy.ts`（Next.js 16 で `middleware.ts` から改称） |
| ログアウト | ✅ | `POST /auth/signout`。`signOutThisApp()` が `local` scope で呼ぶため、共有 Supabase を使う他アプリ・他端末のログインは維持される（#169） |

### ② 給油・燃費可視化 & ガソリンスタンド検索

| 要件 | 状態 |
|------|------|
| 給油入力フォーム | ✅ | 給油画面のハーフモーダルで入力（`/fuel/new`）・登録後確認画面・一覧（日付・金額・給油量・単価・燃費・店舗名の表。行タップの詳細で編集・削除・家計簿送信、#316）・まとめて削除・登録済み店舗クイック選択・入力時の燃費自動計算表示。燃費は前回の満タン以降の走行距離と給油量を合算して満タン給油ごとに出し、サマリー・グラフ・履歴・入力・確認画面で共通（`src/lib/fuel-stats.ts`、#317） |
| 登録店舗管理（設定画面） | ✅ | `registered-gas-station-settings.tsx`, `registered_gas_stations` テーブル |
| 給油レシートから入力 | ✅ | `src/lib/fuel-receipt/`, `fuel-receipt-input.tsx`, `POST /api/fuel/receipt`。新規入力で写真を Claude API に読ませ、日付・給油量・単価・合計金額・ブランド・店舗名を入れる（保存は手動・画像は残さない）。`ANTHROPIC_API_KEY` が無い環境ではボタンを出さない。iOSアプリはカメラの用途説明が入ったビルド（UA に `CarCareCamera`）だけ（#412） |
| AI使用量API | ✅ | `src/lib/ai-usage/`, `GET /api/ai-usage`。Claude API の呼び出しごとの使用量を `ai_usage_logs` に記録し、機能×モデルごとの直近24時間・7日間の集計を返す（認証は共有トークン `OPS_API_TOKEN`）。status-hub の「アプリ別のAI利用」用（#424） |
| ダッシュボード（サマリー、燃費/単価グラフ） | ✅ | `fuel-dashboard.tsx`, `FuelSummary`, `scrollable-trend-line-chart.tsx`, `fuel-price-trend-chart.tsx`, `fuel-efficiency-trend-chart.tsx`。サマリーは直近の燃費（平均との差）・直近の単価（前回との差）・総走行距離・前回の給油（経過日数）の4項目。燃費グラフに全期間の平均線。月別走行距離グラフは廃止（#315） |
| 周辺ガソリンスタンド検索（Geolocation） | ✅ | `gas-station-map-picker.tsx`, `/api/gas-stations`（半径3km検索・近い順10件表示・中心地点の手動店舗登録・地図は常時表示） |
| 登録済み店舗の現在地からの距離表示 | ✅ | `registered-gas-station-picker.tsx`, `/api/registered-gas-stations/nearby`（保存座標または OSM 座標から距離計算） |
| 家計簿（Zaim）へ給油を支出として自動登録 | ✅ | `src/lib/kakeibo/`, `kakeibo-settings.tsx`。給油記録を Asset Manager の `POST /api/receipts/import` へ送り、Zaim への登録は Asset Manager 側（AIDE 経由の Zaim Web 版）が行う。履歴からの手動送信・二重送信防止つき（#26・#141） |

### ③ メンテナンス記録 & カテゴリ動的管理

| 要件 | 状態 |
|------|------|
| カテゴリ CRUD（設定画面） | ✅ | `maintenance-category-settings.tsx`, `maintenance-categories.ts` |
| メンテナンス記録入力（カテゴリ dropdown） | ✅ | メンテナンス画面のハーフモーダルで入力（`/maintenance/new`）, `maintenance-form.tsx`, 一覧・編集・削除・まとめて削除 |
| メンテナンス費用 0 円登録（同時作業の記録用） | ✅ | `MIN_MAINTENANCE_COST = 0`, フォーム・Server Action バリデーション |
| 整備履歴のカテゴリフィルター | ✅ | `maintenance-list.tsx`（カテゴリタップで絞り込み） |
| カテゴリ色の統一（グラフ凡例・整備履歴） | ✅ | `maintenance-category-colors.ts` |
| タイヤごとの走行距離の管理（付け替えの記録・交換の目安） | ✅ | `tire-section.tsx`, `tires.ts`, `tire-stats.ts`（`maintenance_logs.tire_id` を区切りに集計） |
| 走行距離だけの記録（走行距離画面 `/odometer` のカード・車両詳細の履歴・前回の給油から何km） | ✅ | `home-odometer-card.tsx`, `odometer-reading-section.tsx`, `odometer-readings.ts`, `odometer-summary.ts`（`odometer_readings` を今の走行距離の推定に混ぜる） |

### ④ 車両管理

| 要件 | 状態 | 備考 |
|------|------|------|
| 車両登録（名前・メーカー・車種名・型式ほか） | ✅ | `/vehicles` フォーム |
| 車両一覧・編集・削除 | ✅ | `vehicle-list.tsx`, Server Actions |
| 使用中車両の切り替え（`isActive`） | ✅ | 1台のみアクティブ |

### ⑤ スマートフォン PWA 対応

| 要件 | 状態 | 備考 |
|------|------|------|
| `manifest.json`（standalone, theme） | ✅ | `public/manifest.json` |
| Service Worker | ✅ | `scripts/sw.template.js` → ビルド時 `public/sw.js`（`package.json` version でキャッシュ名）。更新検知・自動リロード (`service-worker-register.tsx`)。**開発中は登録しない**。HTML ドキュメントはキャッシュせず、オフライン用フォールバックも持たない（ログイン必須でユーザーごとの内容のため。#184）。静的アセットのみ cache-first |
| モバイルファースト UI | ✅ | `app-bottom-nav.tsx`, `app-page.tsx`, `globals.css`（44px タップ・safe-area）, 全 `(app)` ページ |

---

## 4. 開発・運用フロー、インフラ

### ⑥ Git & GitHub / CI/CD

| 要件 | 状態 | 備考 |
|------|------|------|
| コミットの author | ✅ | 現在は `Claude Code`。`Cursor AI` は初期の機能コミット、Initial commit は別作者 |
| `develop` で開発 → `main` で安定版 | ✅ | 機能は Issue ごとの `issue-<番号>` ブランチ → `develop`。`develop` → `main` は issue-deck の画面の「公開する」で行う（リリースブランチ `release/<番号>` に `release-flow-version.yml` が版ファイル・更新履歴のコミットを積む）。旧 caller の `release-develop-to-main.yml` は廃止済み（#481） |
| `main` マージ時 GitHub Actions デプロイ | ✅ | `deploy.yml`。稼働中 |
| `main` マージ時 Git tag / GitHub Release | ✅ | `package.json` version から `v*` タグを自動作成し、デプロイ成功後に Release を作る。バージョンを据え置いたままの `main` 向け PR は `version-tag-check.yml` が落とす |
| 本番プロセスのメモリ上限 | ✅ | `ecosystem.config.js` の `node_args` で old 領域（128MB）と新世代（`--max-semi-space-size=8`）を両方絞る。old だけだと新世代の広がりでヒープ確保量が上限に張り付き、フルGCが連発して RSS が増え続ける（#324） |

デプロイ手順（workflow）: tag → build → deploy →（成功時のみ）release。build で `npm run build:ci` → VPS の `app-deploy-gate` へ `upload`・`env`・`deploy`（gate が `.env` 同期 → `npm ci` → `deploy/pre-migrate.sh` → `prisma migrate deploy` → pm2 再起動 → 稼働版の照合。#259）

### ⑦ 1Password & 機密情報

| 要件 | 状態 | 備考 |
|------|------|------|
| 秘密情報をリポジトリに含めない | ✅ | `.gitignore`, `.env.example` |
| ローカル開発は 1Password 不要 | ✅ | `.env.local`（DB・Supabase・通知）、`scripts/with-local-env.sh`（#21 で移行） |
| 開発 DB | ✅ | `127.0.0.1:3306` 固定。`npm run db:setup`（`.env.local` の DB_USER/PASSWORD/NAME で作成） |
| 開発環境から本番 DB 確認（1Password 使用） | ✅ | `DB_TARGET=production`, `.env.op`, `scripts/with-op-prod-db.sh`, `scripts/prod-db-tunnel.sh` |
| 本番 Secrets → GitHub Actions / pm2 | ✅ | 実行時の取得先は GitHub の secret / variable（対応表は `.github/secrets-manifest.tsv`）。1Password は人が管理する正で、値が変わったときだけ `scripts/sync-github-secrets.sh` で同期する（car-care#60。デプロイのたびに 1Password を読むと日次レート制限を使い切るため） |

### 環境変数（`.env.local` / ローカル開発、1Password 不要）

| 変数 | 用途 | 備考 |
|------|------|------|
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | ローカル DB 認証 | 値は自由。`npm run db:setup` でユーザー・DB 作成 |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase Auth（開発用プロジェクト） | 本番用とは別プロジェクト（#27）。`service_role` キーは使わない |
| `ACCESS_API_URL` | StatusHub 判定APIの宛先 | 任意。未設定は本番の StatusHub。トークンは issue-deck の共有トークン `CAR_CARE_ACCESS_APP_TOKEN`（#237） |
| `ASSET_MANAGER_IMPORT_SECRET` | Asset Manager の取り込み口の認証 | Asset Manager 側の `ZAIM_SYNC_SECRET` と同じ値。共有トークンが取れないときだけ使う。**ローカル開発専用**で本番へは配らない（#261） |
| `SHARED_TOKEN_API_SECRET` / `ISSUE_DECK_URL` | issue-deck の共有トークン API（#212） | 両方そろうと、`ASSET_MANAGER_IMPORT_SECRET` より共有トークン `ASSET_MANAGER_CAR_CARE_IMPORT_SECRET`を優先する。任意 |
| `ASSET_MANAGER_URL` | 送信先 | 任意。未設定なら `http://127.0.0.1:3102`。ローカルで確認するときは指定する（#141） |
| `ZAIM_ALLOWED_EMAILS` | 家計簿連携を使ってよい Google アカウント | カンマ区切り。**未設定なら誰も使えない**（#26） |

### 環境変数（本番。値の正は 1Password `apps/Car`、実行時は GitHub の secret / variable から渡る）

| 変数 | 用途 |
|------|------|
| `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_HOST`, `DB_PORT` | DB 認証・接続先（ローカルから本番 DB 確認する場合は `.env.op` も使用） |
| `SSH_HOST`, `SSH_USER`, `SSH_PORT` | 本番 DB SSH トンネル |
| `AUTH_URL` | 公開 URL（アプリからは参照しない。Supabase の Redirect URLs 登録・Apache VirtualHost 生成で使う） |
| `MIGRATE_DB_USER`, `MIGRATE_DB_PASSWORD` | マイグレーション専用 DB ユーザー（`ALTER` 権限あり。organization の共通値。未設定なら通常ユーザーへフォールバック） |
| `TARGET_DIR` (`target-dir`) | VPS デプロイ先パス |
| `PORT` (`port`) | 待受ポート |
| `ZAIM_ALLOWED_EMAILS` (`zaim-allowed-emails`) | 家計簿連携を使ってよい Google アカウント（#26） |
| `AIDE_DATA_USER_EMAIL` (`zaim-allowed-emails`) | 秘書向け読み取り API が返すデータの持ち主。ちょうど 1 件でなければ何も返さない（#368） |
| `SHARED_TOKEN_API_SECRET` (`op://apps/car-care/shared-token-api-secret`) / `ISSUE_DECK_URL`（organization variable `APP_BASE_URL`） | 共有トークンの取得（#212）。利用元 `car-care` 専用の鍵（`stk_` で始まる値。#510）。Asset Manager の取り込み口の認証値はレシート取り込み専用の共有トークン `ASSET_MANAGER_CAR_CARE_IMPORT_SECRET` から読み（#496。従来の値の併用は #497 で撤去）、旧 `ASSET_MANAGER_IMPORT_SECRET` は配らない（#261。取得できなければ家計簿連携を出さない）。利用元は issue-deck の設定画面で確認する |

---

## 5. ファーストプロンプト優先項目

| # | 項目 | 状態 |
|---|------|------|
| 1 | PWA `manifest.json` 雛形 | ✅ |
| 2 | Prisma スキーマ（MySQL + Supabase ユーザー紐付け） | ✅ |
| 3 | Webhook 通知基盤（Signaly）。廃止済み（#273） | 🚫 |
| 4 | `ecosystem.config.js` | ✅ |
| — | `develop` ブランチで開発 | ✅ |

---

## 主要ファイル索引（Agent 用）

```
認証:     src/proxy.ts, src/lib/supabase/（`sign-out.ts` = local scope のログアウト）, src/lib/auth-user.ts, src/lib/access/, src/instrumentation.ts, src/lib/auth-header.ts, src/lib/request-origin.ts, src/app/auth/, src/app/login/
車両:     src/app/vehicles/, src/components/vehicle-form.tsx, src/components/vehicle-list.tsx, src/lib/vehicles.ts
給油:     src/app/(app)/fuel/, src/components/fuel-*.tsx, src/lib/fuel-*.ts, src/app/api/gas-stations/route.ts
メンテ:   src/app/(app)/maintenance/, src/components/maintenance-*.tsx, src/lib/maintenance-*.ts
家計簿:   src/lib/kakeibo/, src/app/(app)/settings/kakeibo-actions.ts, src/components/kakeibo-settings.tsx
DB:       prisma/schema.prisma, src/lib/prisma.ts, src/lib/database-url.ts
ローカル環境: .env.local.example, scripts/with-local-env.sh, scripts/setup-db.sh（1Password 不要）
1Password（本番 DB 確認用）: .env.op.example, scripts/with-op-env.sh, scripts/with-op-prod-db.sh, scripts/prod-db-tunnel.sh
PWA:      public/manifest.json, public/sw.js, src/components/app-bottom-nav.tsx, src/components/app-page.tsx
iOS:      ios/（`ios/README.md`）, src/lib/native-app.ts, .github/workflows/ios-testflight*.yml
DevOps:   ecosystem.config.js, .github/workflows/ci.yml, .github/workflows/deploy.yml, .github/workflows/release.yml, .github/workflows/release-flow-version.yml, .github/workflows/version-tag-check.yml, .github/secrets-manifest.tsv, scripts/sync-github-secrets.sh, scripts/construct-database-url.sh, scripts/vps-bootstrap.sh, scripts/reconcile-migrations-deploy.mjs
進捗正本: docs/SPEC_PROGRESS.md  ← このファイル
```

## npm スクリプト（開発）

| コマンド | 用途 |
|----------|------|
| `npm run dev` | 開発サーバー（`.env.local`、1Password 不要） |
| `npm run db:setup` | ローカル MySQL に DB/ユーザー作成 |
| `npm run db:migrate` | マイグレーション適用 (`migrate deploy`) |
| `npm run db:migrate:dev` | 新規マイグレーション作成 (`migrate dev`) |
| `npm run db:check` | DB 接続確認 |
| `npm run db:check:prod` | 本番 DB 接続確認（直結） |
| `npm run db:studio:prod` | Prisma Studio（本番 DB） |
| `npm run db:tunnel:prod` | SSH トンネル（VPS MySQL が localhost 待受の場合） |
| `npm run db:studio:prod:tunnel` | Prisma Studio（トンネル経由） |
| `npm run dev:prod-db` | 開発サーバー + 本番 DB |

---

## 次の推奨タスク（優先順）

仕様書の機能に未実装のものは無い。個々の不具合・改善は GitHub Issues で管理しており、ここには仕様側の残作業だけを置く。

1. **旧 NextAuth・Passkey の残骸の DROP** — `accounts` / `sessions` / `verification_tokens` / `authenticators` と `users.email_verified`。切り戻し余地を残して残置中（#27）。着手するときに Issue を起票する

---

## 更新履歴

| 日付 | 内容 |
|------|------|
| 2026-12-31 | 家計簿連携の Asset Manager への取り込みから、従来の値で送り直す経路を外した。専用の共有トークンだけで呼ぶ（ローカル開発は `ASSET_MANAGER_IMPORT_SECRET`。#497） |
| 2026-12-30 | 使っていないログイン許可の環境変数の配布をやめた。VPS の `.env` に残る値はデプロイ時に空で上書きする（#499） |
| 2026-12-30 | 家計簿連携の Asset Manager への取り込みを、この用途だけの共有トークン `ASSET_MANAGER_CAR_CARE_IMPORT_SECRET` で呼ぶようにした。受け口の本番反映までは、401 のとき従来の値で送り直す（#496） |
| 2026-12-30 | 共通ログイン（SSO）へつなぐ実装を追加した。設定で有効にするまでは今のログインのまま（#488） |
| 2026-12-29 | 給油入力のスタンド地図を常に表示し、登録済み店舗の一覧より上に置いた。選んだ店舗へ地図を移して店舗名を出し、登録済み店舗は検索範囲外でもピンで表示する（#341 の「選択済みでも現在地中心を保つ」は、位置が分かる店舗の選択中は店舗中心に変更）。「地図の中心を店舗として登録」した位置も給油の保存時に登録する（#482） |
| 2026-12-24 | UIの基準に合わせ、装飾（左の色付き線・全大文字・グラデーション・点滅）と重複した説明文を整理し、区切り記号の羅列を行・列に分け、用語を「総走行距離」「Asset Manager」「メンテナンス」にそろえた（#473） |
| 2026-12-23 | レシート読み取りのモデルを Claude Opus 5.6 にし、停止理由 `schema_enforcement_failed` の応答は結果を使わず失敗として扱うようにした（#471） |
| 2026-12-20 | ホームの走行距離カードで、今のメーター値に加えて「前回の給油からの距離」でも記録できるようにした。給油時の総走行距離に距離を足して整数kmで保存する（#458） |
| 2026-12-20 | メンテナンス画面のカード内カードをやめ、給油画面と同じ線区切りの見た目に整理した（#459） |
| 2026-12-20 | 料金を調べる地図で、今の交通情報の取得が遅いと料金検索が後ろで待つことがある不具合と、出発日時の初期値がサーバーの時刻とずれることがある不具合を直した（#456） |
| 2026-12-19 | 走行距離画面の「給油を記録」「メンテナンスを記録」を削除し、給油・メンテナンスの入力を一覧の上のハーフモーダルだけにした。全画面の入力ページは無くし、`/fuel/new`・`/maintenance/new` を直接開くか再読み込みすると一覧へ転送する（#460） |
| 2026-12-19 | 高速道路の全画面の地図で、料金を検索していないときも今の渋滞・通行止・規制を上り・下り別の線で出すようにした（取得元はドラとら。#451） |
| 2026-12-19 | ETC画面の「利用実績／料金を調べる」の切り替えをやめ、利用実績を主画面にした。「高速道路の地図を開く」から全画面の地図（`/etc/map`）を開き、上部の欄で料金を検索、結果は幅1024px以上の画面（PC・横向きのiPadなど）では左のパネル、それより狭い画面では下から出るハーフモーダルに出す（#450） |
| 2026-12-19 | 料金を調べる地図に第二京阪道路・京滋バイパスの線とICを足した（OpenStreetMap）。検索結果に通る道路名と渋滞の予測を出し、ルートを選ぶと地図と区間ごとの内訳を表示する（#446） |
| 2026-12-19 | ETC の料金検索で、ドラぷらの名前と対応が取れないICは検索できないようにした。同名の別のICの料金が出ないようにするため（#443） |
| 2026-12-19 | ETC の料金検索の結果を画面内に出すようにした（ルートごとの通常・ETC・ETC2.0料金、所要時間、距離）。車種の初期値を軽自動車にし、「堺（R26）」のドラぷら名を足した（#437） |
| 2026-12-19 | 料金を調べる地図で高速道路の路線網を強調した。背景を白黒で薄くし、国土数値情報から作った `public/data/highways.json` の線を青で重ねる（#438） |
| 2026-12-19 | ETC の料金検索で、南側の「小郡」（小郡道路）に中国自動車道の小郡ICのドラぷら名が付いていたのを外した（#435） |
| 2026-12-19 | ETC画面に「料金を調べる」タブを足した。地図か名前検索で出発・到着のICを選び、日時と車種を指定してドラぷらの料金検索を開ける。走ったことのある区間は過去の支払額も出す。ICの一覧は国土数値情報（CC BY 4.0）から作った `public/data/interchanges.json`（#430） |
| 2026-12-19 | ETC の月ごとの利用額グラフで、スマホ幅だと「10月」が2行に折り返される不具合を直した（#429） |
| 2026-12-15 | ETC の月ごとの利用額・よく使う区間・直近の利用履歴を見る `/etc` ページを追加し、下部メニューとサイドバーに「ETC」を足した。走行距離画面の「今月の維持費」にも高速料金を加えた。車両では分けず全車両分をまとめて出す。取り込みと同じ許可アカウントにだけ出る（#389） |
| 2026-12-15 | 車両の削除確認の案内に、一緒に消えるタイヤ・走行距離の記録・ETC利用明細と、ETC の取り込みが止まることを足した（#401） |
| 2026-12-15 | 走行距離の記録の削除が通信エラーになったあと、もう一度削除すると「記録が見つかりません」になって行が残ることがある不具合を直した。ETC 取り込み方針に、明細id が取れない行と区間の持ち方を書き足した（#397） |
| 2026-12-15 | ETC の利用明細を AIDE から定期的に取り込み、設定画面で選んだ車両に保存するようにした。家計簿連携の許可アカウントで、共有トークン `AIDE_CARCARE_ETC_TOKEN` が取れる環境にだけ欄を出す（`etc_usages`・`etc_settings` テーブルを追加）（#388） |
| 2026-12-15 | ETC の利用履歴は、Zaim に口座連携された ETC利用照会サービスの明細を AIDE の ETC 専用の読み取り口から取り込む方針に決め、`docs/etc-usage-plan.md` に残した。実装は guchi-apps/aide#1068・#388・#389 に分けた（#384） |
| 2026-12-15 | 走行距離画面（`/odometer`）を新設し、スマホの下部メニューの一番左に「走行距離」を追加した。旧ホームの内容（走行距離カード・整備のお知らせ・記録を追加・今月の維持費）はこの画面へ移し、`/` は `/odometer` へ移動する。サイドバーの「ホーム」も「走行距離」に置き換え（#403） |
| 2026-12-18 | status-hub の「アプリ別のAI利用」に出せるよう、レシート読み取りの AI 使用量を記録し、`GET /api/ai-usage` で返すようにした（`ai_usage_logs` テーブルを追加）。連携先への登録は status-hub 側で行う（#424） |
| 2026-12-17 | レシート読み取りで、一覧に無い系列を読んだときに同名店舗の別系列を選ぶ不具合、読み直しで読めなかった欄に前のレシートの値が残る不具合、合計が燃料額より少ないのに「給油以外が含まれています」と案内する不具合を直した（#416） |
| 2026-12-16 | 給油の新規入力に「レシートから入力」を追加した。写真から日付・給油量・単価・合計金額・スタンドを読み取ってフォームへ入れる。本番で使うには `ANTHROPIC_API_KEY` の登録と再デプロイ、iOSアプリは新しいビルドが要る（#412） |
| 2026-12-15 | 給油・整備とは別にメーター値だけを記録できるようにし、ホームに今の走行距離・前回の給油から・前回の記録から・今月の走行を出すカードを追加した。記録は今の走行距離の推定（メンテナンスの残り距離・タイヤの走行距離・給油画面の総走行距離・秘書向けの推定値）に混ぜ、同じ日は大きい値を採る（`odometer_readings` テーブルを追加）（#376） |
| 2026-12-15 | 装着中タイヤの走行距離を、同じ日に給油と走行距離の記録があると多く数えることがある不具合を直した。走行距離の記録の削除が通信エラーで失敗したあと、削除ボタンが押せないままになる不具合も直した（#391） |
| 2026-12-14 | 車両ごとにタイヤを登録し、メンテナンス記録の「装着したタイヤ」からタイヤごとの走行距離と交換の目安までの残りを表示できるようにした（`tires` テーブルと `maintenance_logs.tire_id` を追加）（#375） |
| 2026-12-14 | develop 向けPRのコンフリクト自動解消の検証コマンドに `npm test` を足し、CI（`ci.yml`）と同じ `lint`・`test`・`build:ci` の3つにそろえた（#379） |
| 2026-12-12 | 全テーブルについて、秘書向けの目録へ「出す情報名」か「出さない理由」を宣言する `src/lib/aide-data/table-exposure.ts` を足し、宣言漏れ・実在しないテーブル・目録との食い違いで落ちるテストを追加した。CI に `npm test` を足した（#373） |
| 2026-12-12 | 秘書（AIDE の汎用読み取り道具）から車両・整備記録・次の整備までの残り・給油記録を引けるように、読み取り専用の目録と取得の API（`/api/aide-data/catalog`・`/api/aide-data/query`）を追加した。共有トークン `CAR_CARE_AIDE_DATA_TOKEN` の Bearer で認証し、`AIDE_DATA_USER_EMAIL` の利用者のデータだけを返す。本番で使うにはトークンの登録と AIDE 側の接続設定が要る（#368） |
| 2026-12-11 | `@claude` コメントから GitHub Actions で実装する旧caller（`claude-issue-dispatch.yml`）を削除した。呼び先が issue-deck#4680 で廃止され `workflows/v59` に無いため、参照タグは上げられない。実装は issue-deck からのホスト実行を使う。レビュー・自動修復などの caller は変えていない（#364） |
| 2026-12-06 | 燃費・ガソリン単価の推移グラフで、左側に二重に空いていた余白（y軸の目盛り列とグラフ内の余白）を詰め、横軸の目盛りを「10/1」形式から「10月」のように月のみの表示にした（#355） |
| 2026-12-06 | 本番のメモリ使用量を調べ、`next start` の Node に新世代ヒープの上限（`--max-semi-space-size=8`）を足した。old 領域だけを 128MB に絞った状態ではフルGCが連発して RSS が増え続けていた（本番ビルドの実測で RSS 227MB→170MB・フルGC 1705回→14回）。StatusHub のスクリーンショットの 1.2GB はデプロイ中（gate の `npm ci` 等）の一時的な値だった（#324） |
| 2026-12-06 | スマホのフッターを、画面下端から浮くカプセル形の半透明（リキッドグラス風・ハンバーガーボタンと同じ材質）にし、選択中の項目を淡いカプセルで示すようにした。ページ下部の余白もフッターの高さに合わせた（lg 未満）（#327） |
| 2026-12-06 | ヘッダーの帯を無くし、画面左上に半透明（リキッドグラス風）のハンバーガーボタンだけを浮かせた（lg 未満）。画面名・戻るリンクは本文の先頭へ、アカウント表示とログアウトはメニュー下部へ移した。開いたメニューもガラス風。iOS アプリの時計まわりの色（`HeaderBand`）は画面の背景色に合わせた（TestFlight 配布で反映）（#326） |
| 2026-12-06 | 給油入力の完了画面で、家計簿の送信枠を「アセットマネージャーへ送信しています」に改め、受け付けられたら自動で「送信しました」へ切り替わるようにした（約3秒おきに読み取り専用で確認・最大約90秒。超えたら「送信に時間がかかっています」と手動確認ボタン）。再送は失敗時の「もう一度送信」だけ（`fuel-log-confirm-panel.tsx`, `getKakeiboSendStatusAction`）（#342） |
| 2026-12-06 | 各画面の左上の見出し（「← ホーム」・画面名・車名）を無くし、右上に車アイコンのボタンを浮かせた。押すと使用中の車両の情報（名前・燃料・車検満了・ナンバー）と車両管理へのリンクのパネルが開く。車両の詳細・編集・削除ページの戻るリンクは本文の上端に残し、編集ページには対象の車名を本文へ出す（`vehicle-info-button.tsx`）（#332） |
| 2026-12-06 | 給油入力の燃費プレビューで、以前の満タン給油が無いときに「前回の満タンから」と表示していたのを、「今回の給油分」（以前の記録が無い）・「最初の記録からの合計」（満タンでない記録だけがある）に変えた。README に残っていた月別走行距離グラフの記述と、本表の #315・#317 の行の不足も直した（#323） |
| 2026-12-06 | 給油情報（`/fuel`）から「給油を記録する」を開くと、給油入力を別画面ではなく一覧の上のモーダルで表示するようにした（Parallel Routes + Intercepting Routes。`src/app/(app)/fuel/@modal/(.)new/`、`fuel-modal.tsx`）。直リンク・ホームやメニューからの `/fuel/new` は従来どおり全画面（#333） |
| 2026-12-06 | 給油情報（`/fuel`）のサマリーを直近の燃費・直近の単価・総走行距離・前回の給油の4項目にし、燃費グラフに全期間の平均線を追加して、月別走行距離グラフを廃止した（#315） |
| 2026-12-06 | 給油入力画面の地図を、開いた時から現在地を中心（「+」に重なる位置）に表示するようにした。スタンドが0件でも現在地中心のままで、スタンド取得後の表示範囲調整も中心を動かさない。給油入力画面では選択済み店舗があっても現在地中心を保つ（#341） |
| 2026-12-06 | 満タンでない給油を挟んだ燃費を、前回の満タン以降の走行距離と給油量を合算して計算するようにした。計算は `src/lib/fuel-stats.ts` の1か所にまとめ、サマリー・グラフ・履歴・入力画面・確認画面で共通にした（#317） |
| 2026-12-06 | メンテナンス（`/maintenance`）の整備履歴を表にし、行タップの詳細モーダルから編集・削除できるようにした。「メンテナンスを記録する」も給油と同じくモーダルで開く（`@modal/(.)new`・`maintenance-modal.tsx`・`maintenance-log-detail-dialog.tsx`）（#350） |
| 2026-12-06 | 給油情報（`/fuel`）の履歴を、カードから表（日付・金額・給油量・単価・燃費・店舗名）に変えた。前回からの距離・累計距離・満タンかどうか・編集・削除・「家計簿へ送る」は、行をタップして開く詳細（`fuel-log-detail-dialog.tsx`）へ移し、家計簿へ未送信の行だけ日付の下に印を出す。スマホは表の中だけ横スクロールする（#316） |
| 2026-12-06 | 画面に直書きされていた青（下部ナビ・サイドメニューの選択中、テキストリンク、チェックボックス、選択中・編集中の面、ユーザーメニューの丸アイコン、ようこそカードのアイコン）もアクセント色の青灰へ寄せた。ダークモードの文字用に明るめの `--accent-text` を追加。グラフの系列色・地図のピン・メンテ分類の色は区別のための色なので対象外（#309） |
| 2026-12-06 | アプリ内のアクセント色（保存などの主ボタン・入力欄のフォーカス枠・選択中やホバー中のカード枠）を、旧配色の青からアイコンと同じ青灰にそろえた。ダークモードは面に沈まないよう一段明るい青灰にした（#308） |
| 2026-12-06 | スマホの下部ナビから「ホーム」「給油を記録」を外し、「給油情報」を「給油」へ改名した。サイドバーの「給油を記録」も削除（ホームはサイドバーに残す。#340） |
| 2026-12-05 | アプリアイコンを、鮮やかな青地の車の絵から、彩度を抑えた青灰（スレート）地のメーターへ作り替えた。ログイン画面・起動画面の背景とログインボタン、`theme_color` / `background_color` も同じ色味にした。ダークモードの背景とアプリ内のアクセント色は変えていない（#303） |
| 2026-12-05 | 画面内の絵文字アイコン（サイドメニュー・下部ナビ・ホーム・車両・空の状態・削除確認・アラート）を、Lucide（ISC License）の形を写した線画アイコンへ置き換えた。部品は `src/components/app-icon.tsx`（`AppIcon` / `AppIconBadge`）で、依存パッケージは追加していない。アプリアイコンと地図上の「★ 登録済み」は変えていない（#295） |
| 2026-12-05 | iOSアプリ（`ios/`。本番のWeb版を表示する WKWebView）と、本番デプロイ後にiOSの配布物が変わったときだけTestFlightの内部テストへ配るワークフローを追加（#294）。ログインは認証シートで行い、戻った認可コードを既存の `/auth/callback` で交換する（`/auth/signin?native=1`）。**TestFlight配布と実機確認は未実施**（App Store Connect と Supabase の初期設定、`develop`→`main` のリリース後に行う。手順は `ios/README.md`） |
| 2026-11-15 | 画面デザインを Morrow に近いフラットな枠線中心へ揃えた。背景は単色、ヘッダー・サイドバー上部は白地＋下線、カードは影なしの 1px 枠線、主ボタンは影・拡縮なし、入力欄はフォーカス時に枠線のみ変化。カード左の色付き帯は廃止。色トークン（`bg-surface`・`border-border`・`text-muted` 等）を `globals.css` に追加（#286） |
| 2026-10-19 | 家計簿連携の認証値（Asset Manager の取り込み口）を、1Password からのフォールバック配布をやめて issue-deck の共有トークン `ASSET_MANAGER_ZAIM_SYNC_SECRET` だけにした。マニフェストと `deploy.yml` から `ASSET_MANAGER_IMPORT_SECRET` を撤去し、VPS の `.env` に残った旧値は空で上書きする。ローカル開発では `.env.local` の値を引き続き使える（#261） |
| 2026-10-18 | 本番デプロイを VPS の `app-deploy-gate` 経由へ移した。organization 共通鍵で SSH 先のシェルを動かす形をやめ、アプリ専用鍵で `upload`・`env`・`deploy` だけを呼ぶ。展開・`.env` 更新・`npm ci`・マイグレーション（直前に `deploy/pre-migrate.sh` でスキーマのずれを補修）・pm2・稼働版の照合は gate が行う（gate 側の対応は guchi-apps/vps#300）。鍵の発行・VPS での登録・同期は、`main` へのリリース前に人が行う（#259） |
| 2026-10-16 | リリース workflow（`release-develop-to-main.yml`）の caller に新方式の入口 `candidate_request`・`finalize_request` を追加し、issue-deck の画面から「候補を作成して検証」→公開準備を起動できるようにした。参照タグは `workflows/v52` のまま（両入力と develop 同期追跡 #4641 を含む）。**同期 push で旧方式のバンプを始めない修正（issue-deck#4650）を含む公開済みタグがまだ無いため、本番対応済みとはしない**。そのタグへの参照更新と通しの確認は issue-deck#4651 で追跡する（#251） |
| 2026-10-01 | 登録店舗の距離が 9999km のように実際より大きく表示される不具合を修正。OSM の ID は node / way / relation で番号が独立しているのに、osmId から座標を引くときに同じ番号の別種別の要素（海外の無関係な node など）を拾って保存していた。Overpass・Nominatim とも給油所のタグ（`amenity=fuel` / `shop=fuel`）を持つ要素だけを採るように直し、osmId のある行の保存済み座標をマイグレーションで一度クリアして取り直させる（#223） |
| 2026-11-01 | Signaly の廃止（guchi-apps/signaly#375）に伴い、ログイン通知と CI・デプロイ・リリースの通知ジョブを撤去（#273）。通知の送信先は用意しない。以下の履歴の Signaly 通知に関する記述は撤去前の経緯 |
| 2026-09-22 | 登録店舗を削除しても画面を開き直すたびに復活する不具合を修正。`RegisteredGasStation` に論理削除用の `deleted_at` を追加し、削除は物理削除ではなくこのフラグを立てる形に変更。給油記録から登録店舗を作り直す sync 処理・給油記録保存時の自動登録の両方で、削除済みの行を復活させないようにした（#178） |
| 2026-09-22 | 給油記録の登録・更新（`createFuelLogAction`/`updateFuelLogAction`）で、記録自体は保存済みなのに登録店舗の更新（`upsertRegisteredGasStationFromFuelLog`）が unique 制約に衝突して例外を投げ、「登録に失敗しました」と表示されて利用者が二重入力してしまう不具合を修正。同関数を osmId・registeredName の両方の候補で既存行を先に引き当てる方式（#179 と同じ考え方）に直し、あわせて登録店舗更新の失敗を家計簿送信と同じ「おまけ」扱いにして給油記録の保存自体は失敗にしないようにした（#177、起点は #167） |
| 2026-09-22 | `notifySignalyLogin()` が読む環境変数名だけ `SIGNALY_WEBHOOK_LOGIN_URL`（旧名）のままで、#119 の改名（`SIGNALY_LOGIN_WEBHOOK_URL` へ）に追従しておらず、本番でログイン通知が一度も送られていなかった不具合を修正。`src/lib/signaly.ts` の参照先を新名へ合わせた（#176、起点は #167） |
| 2026-09-22 | 給油記録から登録店舗を作る同期処理（`syncRegisteredGasStationsFromFuelLogs`）が、同じ登録名で osmId が異なる給油記録が入ると unique 制約に衝突して例外を投げ、`/fuel`・`/fuel/new`・`/settings` の3画面が毎回落ちる不具合を修正。osmId・registeredName の両方の候補で既存行を先に引き当ててから create/update を判断するよう変更（#179、起点は #167） |
| 2026-09-22 | 「近くの登録店舗」API（`/api/registered-gas-stations/nearby`）の外部問い合わせを改善。座標が引けなかった osmId に `geocode_failed_at` を記録し、24時間は再問い合わせしないようにした。Overpass で座標が取れなかった osmId の Nominatim への問い合わせは直列実行から同時実行数2の並列実行へ変更。座標書き戻しの失敗を握りつぶしていた箇所へ `console.error` を追加（#182） |
| 2026-09-22 | ログイン処理（`/auth/callback`）が Signaly へのログイン通知 Webhook をタイムアウト無しで待ち、Signaly 側が応答しない場合にリダイレクトが止まる不具合を修正。`notifySignalyLogin` の `fetch` に `AbortSignal.timeout(5_000)` を追加し、送信自体も `after()` に載せて応答後へ送るよう変更（kakeibo 送信と同じ「おまけ」扱い）（#181、起点は #167） |
| 2026-09-21 | 本ファイルを実態へ合わせた。全体進捗を「約 65%・本番デプロイ未了」から「要件は実装済み・本番稼働中」へ、「本番 VPS / CI/CD 運用」「GitHub Actions デプロイ」「Git tag / Release」を ✅ に、「次の推奨タスク」から済んだ「本番デプロイ初回設定」を外した。Secrets の取得先（GitHub secret / variable。`.github/deploy.env.tpl` は廃止済み）と `main` へのリリース経路（`release-develop-to-main.yml`）の記述も現状に修正（#183） |
| 2026-09-21 | ログアウトと許可外アカウントの拒否で、Supabase の `signOut()` を `local` scope に固定。既定の `global` だと共有 Supabase を使う他アプリ・他端末のセッションまで失効していた。`signOutThisApp()` に一本化し、直接呼び出しを検出する `npm test`（`node:test` + `tsx`）を追加（#169） |
| 2026-09-06 | 給油記録の家計簿登録を、Zaim API での直接登録から Asset Manager 経由へ切り替えた。Zaim API で作った明細は Zaim アプリの「置き換え」候補に並ばず、カード明細で置き換えられないため（asset-manager#300）。car-care は `POST /api/receipts/import` へ送るだけにし、Zaim への登録は Asset Manager（AIDE 経由の Zaim Web 版）が行う。Zaim の OAuth 連携・カテゴリ選択と `ZAIM_CONSUMER_*` / `ZAIM_TOKEN_ENCRYPTION_KEY` を廃止し、`fuel_logs.asset_manager_receipt_id` を追加（#141） |
| 2026-08-25 | ログイン通知の送信先を全アプリ共通の1チャンネルへ変更。Webhook URL を organization secret `SIGNALY_LOGIN_WEBHOOK_URL` から受け取る形にし（環境変数を `SIGNALY_WEBHOOK_LOGIN_URL` から改名）、通知のペイロードへ送信元を表す `source: "car-care"` を追加（#119） |
| 2026-08-19 | 給油記録を家計簿アプリ Zaim の支出として自動登録できるようにした。Zaim API（OAuth 1.0a）の連携情報を `zaim_connections` にユーザーごとに保持し、アクセストークンは `ZAIM_TOKEN_ENCRYPTION_KEY` で暗号化して保存。`ZAIM_ALLOWED_EMAILS` に載せたアカウントにだけ機能を出す。給油履歴からの手動登録と、`fuel_logs.zaim_money_id` による二重登録防止つき（#26） |
| 2026-08-17 | ログインを NextAuth（Auth.js）から Supabase Auth の Google 認証へ移行。`users.supabase_user_id` を追加し既存ユーザーをメールアドレスで紐付け。許可メールアドレスの環境変数による許可ユーザー判定を追加。パスキー（WebAuthn）ログインを廃止。`middleware.ts` を `proxy.ts` へ改称（#27） |
| 2026-07-07 | ローカル開発を 1Password 不要に変更。DB・AUTH_SECRET・Signaly ログイン通知も `.env.local` で管理し、`scripts/with-local-env.sh` を新設（本番 DB 確認は引き続き `.env.op` / 1Password を使用）（#21） |
| 2026-07-07 | Google OAuth を本番・開発で別クライアントに分離。開発用 Client ID/Secret は 1Password ではなく `.env.local`（`.env.local.example` 追加）で管理（#21） |
| 2026-07-07 | Google ログインのみのため許可メールアドレス制限（`ALLOWED_EMAIL`）を廃止 |
| 2026-07-07 | 新規登録・ログイン通知を1つの Signaly ログイン通知に統合（`notifySignalySignup` を削除し `events.signIn` に一本化） |
| 2026-07-07 | アプリ名称を Car Maintenance → Car Care に変更（README / manifest / UI 表記） |
| 2026-07-07 | 新規登録・ログイン通知を Discord から Signaly へ移行（`src/lib/discord.ts` → `src/lib/signaly.ts`、`SIGNALY_WEBHOOK_LOGIN_URL`） |
| 2026-07-07 | 1Password 参照を `apps` ボールト「Car」アイテムに統一（`.env.op.example` 等の `Private/Car Maintenance` 表記を修正） |
| 2026-07-07 | 不要になった `.cursor/rules`（Cursor 向けシンボリックリンク）を削除（AI エディタは Claude Code に統一済み） |
| 2026-06-25 | メンテナンスのカテゴリ色をグラフ凡例と整備履歴で統一 |
| 2026-06-25 | 整備履歴にカテゴリフィルターを追加（タップで絞り込み・再タップで全件表示） |
| 2026-06-25 | メンテナンス費用の 0 円登録を許可（車検などと同時作業の記録用） |
| 2026-06-24 | デプロイ workflow: `deploy` 成功後のみ GitHub Release 作成（失敗時は Release しない） |
| 2026-06-24 | CI Discord 通知（失敗時 + `main` 向け PR のみ、MyRoom / Asset Manager 同様） |
| 2026-06-23 | v1.2.1: CI/build 修正（lint・TypeScript）、本番デプロイ時のマイグレーションドリフト自動解消 |
| 2026-06-23 | v1.2.0: ホームダッシュボード、メンテナンス記録 UI・カテゴリ管理、給油グラフ再構成（燃費・単価・月別走行距離）、給油フォーム UX 改善、パスキー再設定、登録店舗地図編集、本番 DB 開発接続、次回メンテ予定・走行距離グラフ |
| 2026-06-23 | 走行距離グラフに表示年の切替を追加（1〜12月＋前年比較折れ線） |
| 2026-06-23 | ホームダッシュボード（メンテアラート/ようこそ切替、給油・メンテ入力リンク、今月・先月の維持費表示） |
| 2026-06-23 | 登録店舗編集の地図 UX（手動店舗の座標保存、移動後の周辺検索・読込表示、マーカー整理、表示名省略） |
| 2026-06-23 | 給油の単価グラフを全体表示のみに変更（店舗別切替を廃止） |
| 2026-06-23 | 給油グラフを再構成（燃費・単価は1年表示+横スクロール折れ線、走行距離は月別棒+昨年折れ線、月別給油費を廃止） |
| 2026-06-23 | メンテナンス記録 UI（入力・一覧・編集・削除・まとめて削除）と設定画面のカテゴリ CRUD（初期シード: 洗車・オイル交換・タイヤ交換・車検） |
| 2026-06-23 | 給油記録 UX 改善（登録後確認画面のコンパクト化、登録済み店舗の距離順リスト・100m強調、地図は「地図から選択」で表示、中心地点の手動店舗登録、半径1km全件検索） |
| 2026-06-22 | v1.1.0: 給油ダッシュボード強化（燃費・単価の折れ線グラフ、月別給油費の展開表示、走行距離サマリー）、入力時燃費表示、周辺スタンド検索改善 |
| 2026-06-23 | 給油情報サマリーを統合（走行距離2項目・燃費2項目を各1カードにまとめて表示、累計給油費カードを削除） |
| 2026-06-23 | 設定画面 UX 改善（セクション折りたたみ、非表示店舗の表示切替、登録店舗の地図位置更新、アプリ情報をパスキー下へ） |
| 2026-06-23 | 設定画面 UX 改善（項目タップで編集展開、ブランド追加を一覧下へ、登録店舗の並び替え） |
| 2026-06-23 | パスキー登録・再設定時の Discord ログイン通知を抑制（`linkAccount` で登録フローを判別） |
| 2026-06-23 | 設定画面でパスキーの登録・再設定（既存パスキー削除後に再登録、`passkey-settings.tsx`） |
| 2026-06-22 | 燃費の推移グラフを単価推移と同じ折れ線グラフ（月日×燃費）に統一（`TrendLineChart` 共通化） |
| 2026-06-22 | 周辺ガソリンスタンド検索の精度改善（Overpass 件数上限除去・距離順ソート・`shop=fuel` / relation 対応） |
| 2026-06-22 | 単価推移グラフを月日（横軸）× 単価（縦軸）に改善し、店舗ごとの切替を追加 |
| 2026-06-22 | 給油履歴の走行距離表示を総走行距離から登録以降の累計走行距離に変更 |
| 2026-06-22 | 給油情報画面に総走行距離・登録以降の走行距離を表示（`FuelMileageSummary`） |
| 2026-06-22 | 給油入力フォームに燃費の自動計算表示（距離・給油量・満タンからリアルタイム算出） |
| 2026-06-22 | v1.0.1: 本番パスキーログイン修正（`authenticators.credential_id` に unique 追加）、デプロイ `.env` クォート・DB ヘルスチェック |
| 2026-06-21 | 設定画面に登録店舗管理（編集・削除・登録画面への非表示、`registered_gas_stations`） |
| 2026-06-21 | 給油フォームに登録済み店舗クイック選択（`registered-gas-station-picker.tsx`） |
| 2026-06-21 | 給油記録のまとめて削除（選択モード・`deleteFuelLogsAction`） |
| 2026-06-21 | 削除確認をアプリ内 UI に統一（`delete-confirm-panel.tsx`、給油・ブランド設定） |
| 2026-06-21 | 開発環境から本番 DB 確認（`db:*:prod`、SSH トンネル、`DB_TARGET=production`） |
| 2026-06-21 | モバイルファースト UI（ボトムナビ・AppPage・safe-area・44px タップ領域・inputMode） |
| 2026-06-21 | Git tag / GitHub Release workflow 追加（Portfolio 同様、`release.yml` 含む） |
| 2026-06-21 | GitHub Actions デプロイ環境（build/deploy workflow、1Password 参照、VPS bootstrap） |
| 2026-06-21 | 給油記録（入力・一覧・燃費ダッシュボード・周辺スタンド検索 `/fuel`） |
| 2026-06-21 | 車両詳細項目追加（車種名・型式・燃料種別・車検満了日・任意項目） |
| 2026-06-21 | 車両 CRUD（登録・一覧・編集・削除、`/vehicles`） |
| 2026-06-21 | Passkey 初回登録導線・顔認証ログイン実装 |
| 2026-06-21 | 初版作成（基盤実装完了時点の進捗） |
