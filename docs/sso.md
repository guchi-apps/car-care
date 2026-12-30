# 共通ログイン（SSO）

仕様の正本は [status-hub の sso-gateway.md](https://github.com/guchi-apps/status-hub/blob/develop/docs/sso-gateway.md)。ここには car-care 側の実装と検証結果を書く（#488）。

## 切り替え

`SSO_ENABLED=1` のときだけ共通ログインを使う。未設定・`1` 以外は旧ログイン（このアプリから直接 Google）。
旧コールバック `/auth/callback` は残していて、iOSアプリが常に使う。

- 開発: `.env.local` に `SSO_ENABLED=1` と `ACCESS_API_URL=<開発のStatusHub>`
- 本番: repository variable `SSO_ENABLED`（`deploy.yml` が `.env` へ書く）を変えて再デプロイする

有効にする前に、StatusHub の管理画面でアプリ `car-care` の戻り先
`<このアプリのオリジン>/auth/sso/callback` を登録し、StatusHub 側に `SUPABASE_SECRET_KEY` を設定する。
StatusHub と car-care が同じ Supabase プロジェクトでないと成立しない。

## 流れと実装

```
保護ページ（未ログイン） → /auth/signin → StatusHub /sso/authorize → /auth/sso/callback → 元のページ
```

| 役割 | ファイル |
|---|---|
| 自動で送る条件・PKCE・セッションの破棄の判定 | `src/lib/sso/flow.ts` |
| コードの交換（サーバーから。アプリ別トークンは判定APIと同じ） | `src/lib/sso/exchange.ts` |
| 戻り先（state の照合・`verifyOtp`・`user.id` の一致確認） | `src/app/auth/sso/callback/route.ts` |
| 許可の判定と `users` への対応づけ（旧ログインと共通） | `src/lib/auth/complete-login.ts` |

- 自動で送るのは、セッションが無い状態で画面を開く `GET` だけ。ログアウト直後（`car-care-signed-out` Cookie）、
  iOSアプリ、RSC・fetch は送らず、ログイン画面で止まる
- 失敗は自動で再試行しない。`/login?error=…` で止める
- 開始時の値（state・検証値・戻り先）の Cookie は state ごとに分ける。複数タブで同時に始めても
  上書きしない。持つのは5件まで（#494）
- **セッションIDは控えていない。** car-care はログイン方式（`amr`）で通す・通さないを分けていないため、
  読む側が無い。方式を見る処理を足すときは、仕様どおり控えを持つこと
- 全アプリからのログアウト（`sessionsInvalidBefore`）は、アクセストークンの `amr` の時刻と比べて破棄する
- 重要操作の再認証は、car-care に該当する操作が無い

## 動作

| 状況 | 動作 |
|---|---|
| 別のアプリでログイン済み | 操作なしで元のページ（クエリを含む）に届く |
| 許可なし・取り消し済み | StatusHub の拒否画面。ログイン中の取り消しは最大30秒で `/login` |
| ログアウト | このアプリだけ。ログイン画面で止まり、ボタンを押すと操作なしで戻る |
| 全アプリからログアウト | 最大30秒で破棄して `/login` |
| セッションの期限切れ | 共通ログインがあれば操作なしで入り直し、無ければ Google |
| StatusHub停止 | ログイン済みは直前の判定を5分使い、その後は拒否。新規は「共通ログインに接続できません」 |

## 認証方式（端末ごと）

| 利用形態 | 使う方式 | 確認状況 |
|---|---|---|
| Web（ブラウザ） | 共通ログイン | 模擬の認証サーバーで確認。実際の Google では未確認 |
| ホーム画面に追加したWebアプリ | 共通ログイン。ブラウザと Cookie を共有しないため、最初の1回はログインが要る見込み | **実機で未確認** |
| iOSアプリ | 今の方式（認証シート → `carcare://auth-callback`）。共通ログインは使わない | 開始の戻り先は確認。実機では未確認（Swift は変更なし） |

## 検証の記録（2026-12-29〜30・開発環境）

car-care の開発サーバーと status-hub `develop` の `/sso`・判定API・交換APIを実際に動かし、
**Supabase Auth と共有トークンAPIは模擬**、共通ログインのセッションは StatusHub のDBへ直接作った
（「別のアプリでログイン済み」の状態）。ブラウザではなく Cookie を持つスクリプトで通した。

- 操作なしで `/vehicles?from=e2e` に到達。移行前の形（`supabase_user_id` なし）で作った利用者の `users.id` と車両は変わらない
- 拒否を確認: 付与なし・取り消し済み・未登録の戻り先・使用済みコード・`state` の改ざん・認可を始めていないブラウザ
- 上の「動作」の表の各行と、`SSO_ENABLED=0` で旧ログインへ戻ることを確認

本番へ進める前に、実際の Google と開発用 Supabase、端末の実機での確認が要る。
