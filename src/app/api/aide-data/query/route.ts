import { handleQuery } from "@/lib/aide-data/handlers";
import { loadAideData } from "@/lib/aide-data/repository";
import { getSharedToken } from "@/lib/shared-token";

export async function POST(request: Request) {
  return handleQuery(request, { loadToken: getSharedToken, loadData: loadAideData });
}
