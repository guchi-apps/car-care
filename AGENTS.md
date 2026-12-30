<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Car Care — Agent 向けガイド

## 仕様書・進捗

**実装進捗の正本:** [`docs/SPEC_PROGRESS.md`](./docs/SPEC_PROGRESS.md)

仕様書（Discord通知機能追加版）に対する完了/未了の一覧、主要ファイル索引、次タスクは上記を参照すること。  
機能実装・デプロイ完了時は **必ず `docs/SPEC_PROGRESS.md` を更新** すること。

## ブランチ

- 機能開発: `develop`
- 安定版 / 本番デプロイ: `main`（マージ時に GitHub Actions が VPS へデプロイ）

## 開発起動

初回のみ `.env.local` を用意する（1Password 不要。`.env.local.example` 参照）:

```bash
cp .env.local.example .env.local
# DB_NAME / DB_USER / DB_PASSWORD と、開発用 Supabase の URL・publishable key を設定
npm run db:setup && npm run db:migrate
```

```bash
npm run dev
```

WSL2 では `npm run dev` 起動時に Windows 側のポート転送（3000）を自動更新し、LAN の URL を表示する。表示された `Phone: http://…` をスマホのブラウザで開く（PC と同一 Wi-Fi）。WSL 再起動後の初回は UAC（管理者承認）が求められることがある。

手動でポート転送を設定する場合（管理者 PowerShell）:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/wsl-port-forward.ps1
```

- Google ログイン: 開発用 Supabase プロジェクト（本番とは別。`.env.local` で管理）の Redirect URLs に `http://<LAN-IP>.sslip.io:3000/auth/callback` を追加（生 IP は Google が拒否する）

環境変数はローカル開発では `.env.local`（1Password 不要）。1Password（`.env.op`）は本番デプロイ・本番 DB 確認にのみ使用する。詳細は `.env.example` を参照。

## 本番 DB のデータ確認（開発環境）

通常はローカル MySQL（`127.0.0.1:3306`）を使用。本番データの確認が必要なとき:

```bash
op signin
npm run db:check:prod        # 接続確認
npm run db:studio:prod       # Prisma Studio
npm run dev:prod-db          # 開発サーバー（閲覧のみ推奨）
```

VPS の MySQL が localhost のみ待受の場合は SSH トンネルを使用:

```bash
# ターミナル 1
npm run db:tunnel:prod

# ターミナル 2
npm run db:studio:prod:tunnel
# または
npm run dev:prod-db:tunnel
```

`.env.op` に `SSH_HOST` / `SSH_USER` / `SSH_PORT` を登録すること。`prisma migrate dev` は本番 DB ではブロックされる。

<!-- BEGIN:multi-agent-rules -->
## 認証（Supabase Auth）

**共通ログイン（SSO。#488）を `SSO_ENABLED=1` で有効にできる。** 実装・切り戻し・検証結果は [`docs/sso.md`](./docs/sso.md)。

ログインは複数アプリで共有している Supabase プロジェクトの Google 認証で行う（#27）。
このリポジトリに NextAuth（Auth.js）・パスキー（WebAuthn）は**もう無い**。

| 役割 | ファイル |
|---|---|
| 全リクエストのセッション検証・認証ガード | `src/proxy.ts` → `src/lib/supabase/proxy-session.ts` |
| ログイン開始 / コールバック / ログアウト | `src/app/auth/{signin,callback,signout}/route.ts` |
| ログイン中ユーザーの取得 | `src/lib/auth-user.ts`（`getCurrentUser()` / `requireUserId()`） |
| 許可 Google アカウント判定 | `src/lib/access/`（StatusHub の判定API。`client.ts` が呼び出し・`decision.ts` がキャッシュ/失効規則・`src/instrumentation.ts` がハートビート） |

触るときに引っかかりやすい点:

- **ページ・Server Action から `supabase.auth.getUser()` を呼び直さない。** `getUser()` は毎回
  Supabase へ HTTP 往復する。検証は `proxy.ts` が済ませ、結果を `x-car-care-supabase-user-id`
  ヘッダーで後段へ渡している。`proxy.ts` は matcher に一致する全リクエストでこのヘッダーを
  必ず上書き・削除するため、クライアントが同名ヘッダーを詐称しても後段には届かない
- **`middleware.ts` ではなく `proxy.ts`。** Next.js 16 で `middleware` は deprecated になり
  `proxy` へ改称された（`node_modules/next/dist/docs/01-app/02-guides/upgrading/version-16.md`）。
  `proxy` は nodejs ランタイム固定で、edge は使えない
- **ログイン・ログアウトは素のリンク / フォーム POST にする。** `onClick` で `signInWithOAuth` を
  呼ぶとハイドレーション完了までボタンが効かない
- **`NEXT_PUBLIC_*` はビルド時にバンドルへ埋め込まれる。** `deploy.yml` の `deploy` ジョブだけでなく
  `build` ジョブの env にも必要で、CI（`ci.yml`）にもダミー値が要る。値が無いとビルドが通らない
- **`users.id` は Supabase の UUID ではない。** 車両・給油・メンテの外部キーが cuid の `users.id` を
  指しているため差し替えられない。Supabase のユーザー ID は `users.supabase_user_id` に持ち、
  移行前から居るユーザーは初回ログイン時にメールアドレスで紐付ける（`src/lib/auth/complete-login.ts`。旧ログインと共通ログインで共通）
- **`supabase.auth.signOut()` を直接呼ばない。`signOutThisApp()`（`src/lib/supabase/sign-out.ts`）を通す。**
  引数なしの `signOut()` は scope が `global` で、共有 Supabase を使う他アプリ・他端末の refresh token まで
  失効させる。このアプリのセッションだけを捨てるので `local` を明示している（#169）。直接呼ぶ箇所が
  残っていると `npm test` が落ちる。アカウントごと削除する操作を将来作るときだけ、全セッションを
  終了する意図をコメントで明示して `global` を使う
- **ログイン許可は StatusHub の判定APIで決める（#237）。旧 `ALLOWED_GOOGLE_EMAILS` を判定にもフォールバックにも使わない。**
  フォールバックすると、StatusHub で取り消した利用者が通ってしまう。判定は `proxy-session.ts` が毎リクエスト
  （30 秒キャッシュ）で行い、ログイン済みの利用者にも取り消しが効く。StatusHub へ届かないときは直前の判定を
  5 分まで使い、超過・未判定は拒否。トークンは issue-deck の共有トークン `CAR_CARE_ACCESS_APP_TOKEN`
  （管理画面「アプリ」の「トークン発行」で自動登録）から読む
- **リダイレクト先の origin は Host ヘッダーから組む**（`src/lib/request-origin.ts`）。
  `request.url` は 0.0.0.0 待受や sslip.io 経由で実際のホスト名を反映しないことがある

`accounts` / `sessions` / `verification_tokens` / `authenticators` と `users.email_verified` は
旧 NextAuth の残骸で、現在は誰も読み書きしていない（切り戻し余地を残すため残置。DROP は別 Issue）。

## アイコンと起動画面（#132）

アプリアイコンの原本は `scripts/icon.template.svg` の 1 ファイルで、`public/icons/*.svg` と
`*.png`・`src/app/favicon.ico` は `npm run generate:icons` が書き出す（`generate-sw.mjs` と
`sw.template.js` の関係と同じ）。書き出した結果はコミットする。**ビルドでは実行しない**ので、
CI に `rsvg-convert` / `convert` は要らない。

| 役割 | ファイル |
|---|---|
| アイコンの原本（ここだけを編集する） | `scripts/icon.template.svg` |
| 書き出し | `scripts/generate-icons.sh`（`npm run generate:icons`） |
| 画面で使う同じ絵柄 | `src/components/app-mark.tsx` |
| PWA 起動中のローディング画面 | `src/components/app-splash.tsx`, `src/app/globals.css` |

触るときに引っかかりやすい点:

- **アイコンの PNG はファイル名を変えずに中身だけ差し替えてよい**（#132 の計画レビュー）。
  `public/sw.js` は PNG を cache-first で持つ（`isStaticAsset`）が、キャッシュ名は
  `package.json` の version 込みで、`activate` で他のキャッシュを全部消す。本番リリースでは
  必ずバージョンが上がる（`.github/workflows/version-tag-check.yml` が据え置きを落とす）ため、
  デプロイ時点で古いアイコンのキャッシュは消える。`public/` のアセットに長期キャッシュを
  付けている場所も無い（`next.config.mjs` の `headers()` は `/sw.js` だけ）。
  **バージョンを上げずにローカルで確認するときだけ**、SW のキャッシュに古い PNG が残る。
  その場合は DevTools の Application → Service Workers で unregister する
- **`app-mark.tsx` は `icon.template.svg` の写し。** 片方だけ直すとアイコンと画面がずれる。
  グラデーションの `id` は 1 ページに 2 つ置いても衝突しないよう `idPrefix` で分ける
  （`useId` はサーバーコンポーネントで使えない）
- **起動画面の表示・非表示は CSS で決めている。** `@media (display-mode: standalone)` のときだけ
  表示し、ハイドレーション後に `<html data-app-ready>` が立つと消える。
  **JS が動かなかった場合に備えて `animation: … 8s forwards` の保険を必ず残すこと。**
  これが無いと、起動画面が残ったままアプリを操作できなくなる
- **Tailwind v4 で `h-6.5` のような値は生成されない**（`.5` 刻みは一部だけ）。クラス名を書き
  間違えてもビルドは通り、CSS が出ないだけで無言で崩れる。新しい値を使ったら
  `curl` で `/_next/static/chunks/*.css` を取って、その宣言が出ているかを確かめるのが速い

## iOSアプリ（#294）

`ios/` は本番のWeb版を表示する薄いアプリ（SwiftUI + WKWebView）で、TestFlightの内部テストにだけ配る。
構成・配布・初期設定は [`ios/README.md`](./ios/README.md)。

- **ログインの戻り先 `carcare://auth-callback` は3か所で一致させる**（`src/lib/native-app.ts`・
  `ios/CarCare/AppConfig.swift`・Supabase の Redirect URLs）。クエリは付けない
- **ログイン開始はアプリが `/auth/signin` を横取りして `native=1` を足す。** ログインのリンクを
  `onClick` や別のパスへ変えると、アプリからログインできなくなる
- **subpc に Xcode は無い。** Swift を変えたら `ios/scripts/remote-build-check.sh`（Mac mini）でビルドを確かめる

## 秘書向けの読み取りAPI（#368）

秘書（Morrow のチャット）が AIDE の汎用道具 `list_data_sources`・`query_data` 経由で引くための、
読み取り専用の口。契約の正本は `guchi-apps/aide` の `docs/app-data-contract.md`。

| 役割 | ファイル |
|---|---|
| `GET /api/aide-data/catalog`・`POST /api/aide-data/query` | `src/app/api/aide-data/` → `src/lib/aide-data/handlers.ts` |
| 目録（出す情報・条件・項目） | `src/lib/aide-data/catalog.ts` |
| 条件の検証と応答の組み立て / DB の読み取り | `src/lib/aide-data/{query,repository}.ts` |
| Bearer の照合と対象利用者 | `src/lib/aide-data/auth.ts` |

触るときに引っかかりやすい点:

- **項目を足すときは `catalog.ts` と `query.ts` の両方を直す。** 片方だけだと `npm test` が落ちる。
  AIDE は目録に無い項目を落とす
- **テーブルを足したら `table-exposure.ts` に「出す情報名」か「出さない理由」を宣言する（#373）。**
  `prisma/schema.prisma` の `model` と宣言・目録が食い違うと `npm test`（CI でも実行）が落ちる
- **敏感な情報は足さない。** この経路は AIDE のまとめた権限に含まれ、認可済みの接続から確認なしで読める。
  位置が分かるもの（給油所の名前・座標）、ナンバープレート、メールアドレス、家計簿連携の情報は出さない
- **認証は共有トークン `CAR_CARE_AIDE_DATA_TOKEN`、対象は `AIDE_DATA_USER_EMAIL`（ちょうど1件）。**
  どちらかが欠けると拒否する（401 / 503）。`proxy.ts` ではログイン不要のパスにしているので、
  このパスへ口を足すときはハンドラ側の認証を必ず通す

## AI使用量API（#424）

status-hub の「アプリ別のAI利用」が `GET /api/ai-usage` を読む。実装は `src/lib/ai-usage/`、
応答の形の正は `guchi-apps/status-hub` の README（1行でも形が違うと丸ごと採用されない）。

- **Claude API を呼ぶ箇所を足したら、使用量を `saveAiUsage()` で記録し、`AI_FEATURE_LABELS` へ名前を足す。**
  足し忘れるとその機能は使用量に出ない
- 認証は共有トークン `OPS_API_TOKEN`（環境変数へは配らない）。取れなければ 401
- 残すのは回数とトークン数だけ。画像・読み取り結果・利用者は持たない

## 家計簿（Zaim）連携（#26・#141）

給油記録を家計簿の支出として登録する。**car-care は Zaim へ直接書かない。**
Asset Manager（`guchi-apps/asset-manager`）の取り込み口へ送り、Zaim への登録は Asset Manager が
AIDE 経由で Zaim の Web 版（my.zaim.net）の入力画面から行う。

```
給油記録の保存
  └ POST <Asset Manager>/api/receipts/import（source: "car-care"）
      └ Asset Manager が内訳を決める（分類履歴・確認画面）
          └ AIDE が Zaim Web 版の入力画面から登録
              └ カード明細が届いたら Zaim 標準の「置き換え」で統合する
```

| 役割 | ファイル |
|---|---|
| 送信先と許可メールの判定 | `src/lib/kakeibo/config.ts` |
| 取り込み口の呼び出し | `src/lib/kakeibo/client.ts` |
| 自動送信のオンオフ・支払元カード名 | `src/lib/kakeibo/settings.ts` |
| 給油記録 → 送信内容の組み立て | `src/lib/kakeibo/fuel-send.ts` |

触るときに引っかかりやすい点:

- **Zaim API で作った明細は「置き換え」候補に並ばない**（asset-manager#300 の実測）。品目・出金元・
  日付・金額をまったく同じにしても並ばず、Web 版の入力画面で作った明細だけが並ぶ。分かれ目は
  条件の中身ではなく**作成経路**にある。**「API の方が簡単だから」で戻してはいけない。**
  戻すと、カード明細が届いても置き換えられない支出が家計簿に溜まり続ける
- **Zaim の画面を操作できるのは AIDE だけ。** Playwright と Zaim のログイン状態を持っているのが
  AIDE のため（asset-manager の `docs/zaim-auto-sync.md`「責務の分担」）。car-care から AIDE を
  直接叩かないのは、確認画面・分類履歴・置き換えの管理を Asset Manager に一本化しているから
- **自動送信は `after()` で応答の後に走らせる**（`src/app/(app)/fuel/actions.ts` の
  `scheduleKakeiboSend`）。Asset Manager は内訳が決まっている支出をその場で Zaim Web 版へ登録
  するため、応答までヘッドレスブラウザの操作（数十秒）が入る。給油の保存でそれを待たせない
- **Asset Manager が落ちても給油記録の保存は成功させる。** `sendFuelLogToKakeibo()` は例外を
  投げず status を返す。家計簿の都合で車の記録を落とさない
- **二重送信は `fuel_logs.asset_manager_receipt_id` の有無で防ぐ**（#141 より前に Zaim API で
  登録した記録は `zaim_money_id`）。送り直しても Asset Manager 側が `externalId` で弾く
- **給油量は品名ではなく `usage` で渡す。** 品名に混ぜると Asset Manager の分類履歴のキーが
  毎回変わり、一度決めた内訳が二度と当たらなくなる
- **Asset Manager の認証値は issue-deck の共有トークン `ASSET_MANAGER_CAR_CARE_IMPORT_SECRET`（レシート取り込み専用。#496）
  から実行時に取る。** 取れないか 401 のときは従来の `ASSET_MANAGER_ZAIM_SYNC_SECRET` で送る（受け口の本番反映を確かめたら外す）
  （`src/lib/shared-token.ts`。10 分キャッシュ・失敗時は直前の値・無ければ `ASSET_MANAGER_IMPORT_SECRET`）。
  **`ASSET_MANAGER_IMPORT_SECRET` は本番へ配らない（#261）。** 共有トークン API を持たないローカル開発のためだけの
  逃げ道で、マニフェスト・`deploy.yml` に戻さない（戻すと 1Password と共有トークンの二重管理に戻る）。
  `deploy.yml` は VPS の `.env` に残った旧値を空で上書きしている（gate は送らなかった変数を消さないため）。
  共有トークンが取れているかは、**issue-deck の設定画面で利用元に `car-care` が出ているかで確認する**（#212）。
  値と Bearer はログに出さない
- **認証値（共有トークン、ローカルでは `ASSET_MANAGER_IMPORT_SECRET`）が取れない環境では連携 UI を出さない。** 未設定でも画面が壊れない
  ようにするため。判定は `isKakeiboAvailableFor(email)` の 1 か所に寄せてある
- **テーブルは `kakeibo_settings`、モデル名は `KakeiboSetting`。** OAuth 時代（#26）の列は #146 で
  DROP 済みで、残っているのは「自動で送るか」「支払元カード名」「最後に送った日時」だけ。
  一方で環境変数は `ZAIM_ALLOWED_EMAILS` のまま（1Password・`secrets-manifest.tsv`・`deploy.yml`・
  VPS の `.env` が連動するため据え置き）

## ETC利用明細の取り込み（#388）

AIDE の ETC 専用の読み取り口（guchi-apps/aide#1068）を読み、`etc_usages` に溜める。方針は
[`docs/etc-usage-plan.md`](./docs/etc-usage-plan.md)、実装は `src/lib/etc/`。

- **AIDE が返すのは直近の約2か月分だけ。** 古い履歴は car-care の DB にしか無い
- **削除の判定は `reconcile.ts` の条件を緩めない。** 応答が欠けているだけで明細が消えると、取り直せないことがある
- **区間・日付は秘書向けAPIにもログにも出さない**（行動範囲が分かる）
- 許可アカウントは家計簿連携と同じ `ZAIM_ALLOWED_EMAILS`

## 本番デプロイとDBユーザー

本番の共有 MariaDB では、アプリのランタイムが使う通常ユーザー（`SHARED_DB_USER`）に `ALTER` 権限が
無い。DDL を伴う処理はマイグレーション専用ユーザー（`SHARED_DB_MIGRATE_USER` /
`SHARED_DB_MIGRATE_PASSWORD`。organization の Secrets で全アプリ共通）で実行する。

本番デプロイは VPS の `app-deploy-gate`（`guchi-apps/vps#275`）を通す（#259）。`deploy.yml` の `deploy` ジョブは
**アプリ専用の鍵**（マニフェストの `SSH_PRIVATE_KEY`＝`op://apps/car-care/deploy-ssh-key`）で `ssh … upload` → `ssh … env` →
`ssh … deploy` の3語だけを呼び、展開・`.env` 更新・`npm ci`・マイグレーション・pm2（`ecosystem.config.js` の `car-app`）・
稼働版の照合（`/api/app-version` の `sha` と `APP_COMMIT_SHA`）は gate が行う（`guchi-apps/vps#298`・`#300`）。
`deploy.yml` 自身はもう SSH 先でシェルを実行しない。

gate は `MIGRATE_DATABASE_URL` を `.env` へ書かず、次の2か所だけをマイグレーション専用ユーザーで実行する。

- `deploy/pre-migrate.sh` → `node scripts/reconcile-migrations-deploy.mjs`（`scripts/migration-repairs.mjs` の `ALTER TABLE` を実行しうる。
  `MIGRATE_DATABASE_URL` があればその接続先を使う）
- `prisma migrate deploy`（Prisma CLI は devDependencies にあるため、gate がマイグレーションの間だけ全依存を入れる）

鍵の発行・VPS での登録（`sudo scripts/setup-app-keys.sh add --app <置き場の名前>`）・GitHub への同期は人の作業で、
**`develop`→`main` のリリース PR をマージする前に**済ませる（済ませないと本番デプロイが鍵で失敗する）。
gate のアプリ名は置き場（`/home/github-user/apps/<名前>`）の名前に合わせる。

触るときに引っかかりやすい点:

- **テーブル追加だけのマイグレーションは通常ユーザーでも通ってしまう。** 列を足す変更を入れて初めて
  `ALTER command denied`（MySQL 1142）で落ちるため、気付くのがデプロイ時になる（#91）
- **失敗した記録が `_prisma_migrations` に残ると、以降どのデプロイも同じ場所で止まる**（Prisma の
  P3018）。`reconcile-migrations-deploy.mjs` が未完了の記録をロールバック扱いにして復帰させている
- **`reconcile-migrations-deploy.mjs` は `import "dotenv/config"` を使う。** dotenv は既存の環境変数を
  上書きしないので、gate が渡す `MIGRATE_DATABASE_URL`（または `DB_USER=... node ...` の前置き）が `.env`（通常ユーザー）より
  優先される。逆に `.env` を書き換えて切り替えようとしてはいけない（ランタイムの接続情報が変わる）
- **`MIGRATE_*` が未設定の環境では通常ユーザーへフォールバックする。** Secrets を持たない fork や
  検証用リポジトリでもデプロイ手順が壊れないようにするため

# マルチエージェント運用

Issue の計画・実装・develop向けPR作成は、issue-deck の画面からホスト上のセッションで行う。
`@claude` コメントから GitHub Actions で実装する経路（`claude-issue-dispatch.yml`）は廃止した
（guchi-apps/issue-deck#4680・car-care#364）。**呼び先がもう無いので、復活させない。**

GitHub Actions に残るのは、PRレビュー・CI失敗やコンフリクトの自動修復・進捗の報告・リリースなど。
ワークフローの実体は `guchi-apps/issue-deck` にあり、このリポジトリの `.github/workflows/` には
`uses:` で参照する薄い caller を置いている（`@workflows/vN` のタグ固定）。

**GitHub Actions 上での実行は、このリポジトリをチェックアウトしたワークツリーしか参照できない。**
したがって無人実行でも守られる必要があるルールは、このファイルに明文化しておく必要がある。

設計・運用の詳細は issue-deck 側を参照する。

- 進捗管理の設計: [progress-status-architecture.md](https://github.com/guchi-apps/issue-deck/blob/main/docs/progress-status-architecture.md)
- Actions実装の廃止: [actions-implementation-retirement.md](https://github.com/guchi-apps/issue-deck/blob/main/docs/actions-implementation-retirement.md)

## ブランチ命名（上の「ブランチ」節への追加）

Issue専用ブランチは `develop` から作成し、ブランチ名は **`issue-<Issue番号>`** とする（例: `issue-32`）。
ワークフローはブランチ名から対象Issueを特定するため、**この命名規約に従わないブランチはすべて対象外**になる。

デフォルトブランチは `develop` にしておく。`issues`・`workflow_run` イベントはデフォルトブランチの
ワークフローしか起動しないため、`main` にすると develop の変更が反映されなくなる。

## Issueの進捗

**進捗は GitHub Projects の Status で管理する。進捗ラベルは存在しない**
（issue-deck#1010 / #991 Phase 5 で `01.wip`〜`09.main` を廃止した）。

1. `Ready` — 未着手
2. `Planning` — 計画検討中（`21.plan-required` 選択時のみ経由）
3. `Implementation` — 実装中
4. `Develop PR` — developへPR作成・マージ中
5. `Develop` — developへマージ完了（main未反映）
6. `Release` — mainへPR作成・マージ中
7. `Done` — mainへマージ完了。この時点でissueをcloseする

**`gh issue edit` で進捗を進めることはできない。** Status を書けるのは issue-deck だけで、
ワークフローは進捗報告API（`POST /api/progress`）へ報告する。ブランチのpush・PR作成・PRマージを
トリガーに自動で遷移するため、エージェントが自分で進捗を動かす必要はない。

## 条件を表すラベル（進捗とは別軸）

Status = 今どこにいるか、Label = どんな性質・条件があるか、という役割分担にしている。

| ラベル | 意味 |
|---|---|
| `00.check-user` | ユーザーの確認・指示が必要。どの段階でも併用する |
| `00.qa-answered` | 質問への回答のみ完了（`00.check-user` と常に併用） |
| `11.local` | ローカル（VSCode等）で対応中。付いている間はレビュー指摘の自動修正を起動しない |
| `21.plan-required` | 実装前に計画を提示し承認を得る |
| `22.merge-confirm-required` | 内容によらず、developへのマージ前に必ず `00.check-user` を付ける |
| `23.preview-required` | PR作成前に開発サーバーでの画面確認を必須にする |
| `24.screenshot-required` | PR作成前にスクリーンショット取得を必須にする |

## 検証コマンド

**`typecheck` の npm script は無い。** CI（`.github/workflows/ci.yml`）は `lint`・`test`・`build:ci` を
実行しており、型チェックは `build:ci` の `next build` が含む。
`test` は #169 で追加した `node:test` + `tsx` の最小構成で、#373 から CI でも実行する。
テストランナー（vitest 等）は入れていない。**存在しないコマンドを探さず、下記を使うこと。**

| 目的 | コマンド |
|---|---|
| Lint | `npm run lint` |
| ビルド（型チェックを含む） | `npm run build:ci` |
| 単体テスト（`src/**/*.test.ts`） | `npm test` |

`npm run build`（`build:ci` ではない方）は `scripts/with-local-env.sh` を通すためローカル環境の
`.env` を要求する。**CI・無人実行では `build:ci` を使う。**

`next/headers` を使うサーバー専用モジュール（`src/lib/auth-user.ts` など）は、開発サーバーを起動しなくても
tsx で単体実行して振る舞いを確かめられる。`next/headers` をスタブへ差し替える `paths` を書いた
tsconfig を作り、`npx tsx --tsconfig <その tsconfig> <検証スクリプト>` で読み込む
（送信先はローカルに立てた `node:http` のサーバーにして、実際のボディを目視する）。
Webhook の送信ボディのように「型は通るが値が違う」類の変更は、これが最も軽い確認手段になる（#119）。

## 自動マージ不可カテゴリ

以下に該当する変更は自動マージせず `00.check-user` を付与してユーザーの確認を待つ。

- 認証・認可
- DBスキーマ変更・マイグレーション（`prisma/migrations/**`）
- 本番環境の設定
- GitHub Actionsやデプロイ設定（`.github/workflows/**`）
- Secretsや環境変数（`.env*`）
- 課金・決済
- 大規模な依存関係の更新
- `develop` → `main` のマージ

## 実装エージェントの禁止事項

- `main` / `develop` への直接コミット・push
- 他Issueのブランチの編集
- 不要なforce push
- 自分が作成したPull Requestの自己マージ

## コミット・PR・コメントの書き方

- コミットメッセージ・PRタイトル・PR本文・issueコメントは**日本語**で書く
- コミットの author は `Claude Code <claude-code@example.com>` にする
- `develop` 宛のPR本文には、対応Issue・実装内容・テスト内容・確認方法・注意点を記載する。
  developマージ時点ではissueをcloseしない運用のため、`closes #番号` / `fixes #番号` は使わず
  `#番号` のみ記載する
- 機能実装・デプロイ完了時は `docs/SPEC_PROGRESS.md` を更新する（上の「仕様書・進捗」節のとおり）

## 依存関係の追加

新しい依存関係を追加する前には、必ずユーザーに確認を取る。無人実行では確認相手がいないため、
追加が必要だと判断した場合は追加せずに作業を止め、`00.check-user` を付与したうえで
なぜ必要かをIssueコメントで相談する。
<!-- END:multi-agent-rules -->
