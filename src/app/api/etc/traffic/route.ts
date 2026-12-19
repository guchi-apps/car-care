import { getCurrentUser } from "@/lib/auth-user";
import { isEtcAvailableFor } from "@/lib/etc/sync";
import { getTrafficLines, TRAFFIC_TIERS } from "@/lib/etc/traffic";

/**
 * 高速道路の今の渋滞・通行止・規制の線（#451）。ドラとらから全国分を取り、5分キャッシュする。
 * Server Action は1件ずつ順に実行され、応答が遅いと料金検索が後ろで待つため、GET にしている（#456）。
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !(await isEtcAvailableFor(user.email))) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const value = new URL(request.url).searchParams.get("tier");
  const tier = TRAFFIC_TIERS.find((candidate) => String(candidate) === value);
  if (!tier) return Response.json({ ok: false }, { status: 400 });

  return Response.json(await getTrafficLines(tier));
}
