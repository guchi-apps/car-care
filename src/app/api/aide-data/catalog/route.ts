import { handleCatalog } from "@/lib/aide-data/handlers";
import { getSharedToken } from "@/lib/shared-token";

export async function GET(request: Request) {
  return handleCatalog(request, { loadToken: getSharedToken });
}
