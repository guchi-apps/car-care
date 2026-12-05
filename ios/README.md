# Car Care iOSアプリ

本番のWeb版（`https://car.gucchii.com`）を表示する薄いアプリ（SwiftUI + WKWebView）。画面と機能はWeb版が正で、
**Webだけの変更ではアプリを配り直さない。** 配布はTestFlightの内部テストまで（App Store公開はしない）。

| 項目 | 値 |
|---|---|
| 表示名 | Car Care |
| Bundle ID | `com.gucchii.carcare` |
| scheme | `CarCare`（`CarCare.xcodeproj`） |
| 最小iOS | 18.0 |
| ログインの戻り先 | `carcare://auth-callback` |
| iOS変更として判定するパス | `ios/CarCare/`・`ios/CarCare.xcodeproj/`・`ios/Info.plist` |

## ファイル

| ファイル | 役割 |
|---|---|
| `CarCare/WebViewModel.swift` | WebView・ログインの切り替え・外部リンク・通信エラー・`confirm()` |
| `CarCare/NativeAuth.swift` | 認証シート（`ASWebAuthenticationSession`） |
| `CarCare/AppConfig.swift` | URL・ログインの戻り先（Web側の `src/lib/native-app.ts` と一致させる） |
| `scripts/ios-changes.mjs` | 配布が要るかの判定（最後に配布したタグ `ios-testflight/<番号>` との差分） |
| `scripts/asc-api.mjs` | App Store Connectの処理待ち・内部グループへの配布 |
| `scripts/remote-build-check.sh` | Mac miniで署名なしビルド（subpcにXcodeが無いため） |

アイコンは `scripts/icon.template.svg` が原本で、`npm run generate:icons` が書き出す。

## ログインの流れ

1. WebViewが `/auth/signin` を開こうとしたら、`native=1` を付けて開き直す
2. サーバーがPKCEの検証値をCookieへ書き、Supabaseの認可URLへ返す
3. アプリは認可URLだけを認証シートで開く
4. `carcare://auth-callback?code=…` で戻ったら、WebViewで `/auth/callback?code=…` を開く（以降はWebと同じ）

## 配布

本番デプロイ（`Deploy to Production`）が成功すると `.github/workflows/ios-testflight-trigger.yml` が
`ios-testflight.yml` を起動し、iOSの配布物に変更があるときだけ配る。初回は必ず配る。
手動では Actions の「iOS TestFlight」を実行する（`dry_run`＝判定だけ、`force`＝変更が無くても配る）。

- 版番号は `package.json` の `version`、ビルド番号は run から採番する（`project.pbxproj` の値は使わない）
- アーカイブは署名せず、書き出しでクラウド署名する（使い捨てランナーが開発用証明書を作り続けないため）
- TestFlightのビルドは90日で切れる。Webだけの更新が続いたら `force` で配り直す

## 初期設定（一度だけ・本人操作）

1. [Apple Developer の Identifiers](https://developer.apple.com/account/resources/identifiers/list) で App ID `com.gucchii.carcare` を登録（Capabilityの追加は不要）
2. App Store Connect で新規App（iOS・日本語・Bundle ID `com.gucchii.carcare`・SKU `car-care`）
3. TestFlight で内部テストグループを作り、自分を追加（複数ある場合は repository variable `TESTFLIGHT_GROUP` に名前を指定）
4. Supabase（本番の共有プロジェクト）の Authentication → URL Configuration → Redirect URLs に `carcare://auth-callback` を追加
5. developをmainへリリースしたあと、Actions の配布結果を確かめ、iPhoneのTestFlightから入れてログイン・給油所の地図（位置情報）を確認

APIキー（`ASC_KEY_ID`・`ASC_ISSUER_ID`・`ASC_KEY_P8`）はチーム共用の値を1Passwordから同期する（`.github/secrets-manifest.tsv`）。
署名やAPIで認証エラーになる場合は、キーの失効・権限（クラウド署名にはAdmin）を確かめる。

## Macでの確認

```bash
ios/scripts/remote-build-check.sh   # 署名なしのシミュレータ向けビルド
```
