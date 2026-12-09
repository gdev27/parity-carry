import { NextRequest } from "next/server";
import { isAsset } from "@/lib/assets";
import { noStoreJson } from "@/lib/server/http";
import { loadParity } from "@/lib/server/parity";

export async function GET(request: NextRequest) {
  const assetParam = request.nextUrl.searchParams.get("asset")
    ?? request.nextUrl.searchParams.get("currency");
  if (!isAsset(assetParam)) {
    return noStoreJson({ ok: false, error: "asset must be SOL, ETH, or BTC" }, 400);
  }
  const expiry = request.nextUrl.searchParams.get("expiry");
  const payload = await loadParity(assetParam, expiry);
  const status = payload.ok ? 200 : 502;
  return noStoreJson(payload, status);
}
