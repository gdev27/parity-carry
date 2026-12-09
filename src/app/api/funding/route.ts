import { NextRequest } from "next/server";
import { isAsset } from "@/lib/assets";
import { loadFunding } from "@/lib/server/funding";
import { noStoreJson } from "@/lib/server/http";

export async function GET(request: NextRequest) {
  const asset = request.nextUrl.searchParams.get("asset");
  if (!isAsset(asset)) return noStoreJson({ ok: false, error: "asset must be SOL, ETH, or BTC" }, 400);
  return noStoreJson(await loadFunding(asset));
}
