import { NextRequest } from "next/server";
import { isAsset } from "@/lib/assets";
import { noStoreJson } from "@/lib/server/http";
import { loadJupiterOrder } from "@/lib/server/jupiter";

export async function GET(request: NextRequest) {
  const asset = request.nextUrl.searchParams.get("asset");
  const side = request.nextUrl.searchParams.get("side");
  const amount = request.nextUrl.searchParams.get("amount") ?? "";
  const taker = request.nextUrl.searchParams.get("taker");
  if (!isAsset(asset)) return noStoreJson({ ok: false, error: "asset must be SOL, ETH, or BTC" }, 400);
  if (side !== "buy" && side !== "sell") return noStoreJson({ ok: false, error: "side must be buy or sell" }, 400);
  return noStoreJson(await loadJupiterOrder(asset, side, amount, taker));
}
