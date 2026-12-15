/**
 * サーバーが起動したときに 1 回だけ走る（Next.js の instrumentation）。
 *
 * StatusHub の共通アクセス設定へ、利用者の操作が無くても 5 分以内に 1 回は確認を送り、適用中の版を伝える
 * （管理画面の「反映済み」の根拠になる）。4 分ごと＋起動直後。
 *
 * あわせて ETC の利用明細の定期取り込みを始める。
 */
export async function register(): Promise<void> {
  // Edge ランタイムでも呼ばれる。Node 側でだけ動かす。
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { sendAccessHeartbeat } = await import("@/lib/access/client");
  void sendAccessHeartbeat();
  setInterval(() => void sendAccessHeartbeat(), 4 * 60 * 1000).unref();

  // ETC の利用明細を AIDE から取り込む（#388）。AIDE の巡回は1日数回で、返るのは直近の約2か月分
  // だけなので、3時間ごと＋起動直後で取りこぼさない。取り込み設定が無ければ何もしない。
  const { runScheduledEtcImport } = await import("@/lib/etc/sync");
  void runScheduledEtcImport();
  setInterval(() => void runScheduledEtcImport(), 3 * 60 * 60 * 1000).unref();
}
