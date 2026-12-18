import { handleAiUsage } from "@/lib/ai-usage/handler";
import { loadAiUsageRows } from "@/lib/ai-usage/log";
import { getSharedToken } from "@/lib/shared-token";

/** status-hub の「アプリ別のAI利用」が読む、AI の使用量（#424）。 */
export async function GET(request: Request) {
  return handleAiUsage(request, {
    loadToken: getSharedToken,
    loadRows: loadAiUsageRows,
  });
}
