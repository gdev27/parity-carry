import { NextRequest, NextResponse } from "next/server";
import { poolOhlcv, tokenPools, walletBalances } from "@/lib/coingecko";
import { jupiterOrder, MINTS } from "@/lib/jupiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address");
  const amountLamports = req.nextUrl.searchParams.get("amount") ?? "100000000";
  const taker = req.nextUrl.searchParams.get("taker") ?? undefined;
  const side = req.nextUrl.searchParams.get("side") ?? "sell_sol"; // sell_sol => SOL->USDC

  try {
    const inputMint = side === "buy_sol" ? MINTS.USDC : MINTS.SOL;
    const outputMint = side === "buy_sol" ? MINTS.SOL : MINTS.USDC;
    const quote = await jupiterOrder({
      inputMint,
      outputMint,
      amount: amountLamports,
      taker,
    });

    let holdings: unknown[] = [];
    if (address) {
      const bal = await walletBalances(address);
      holdings = (bal.data ?? []).map((r) => r.attributes);
    }

    let poolDepth: { address?: string; reserveUsd?: number; name?: string } | null = null;
    let ohlcvLen: number | null = null;
    try {
      const pools = await tokenPools(MINTS.SOL);
      const top = pools.data?.[0]?.attributes;
      if (top?.address) {
        poolDepth = {
          address: top.address,
          reserveUsd: top.reserve_in_usd ? Number(top.reserve_in_usd) : undefined,
          name: top.name,
        };
        const candles = await poolOhlcv(top.address);
        ohlcvLen = candles.data?.attributes?.ohlcv_list?.length ?? null;
      }
    } catch {
      poolDepth = null;
    }

    return NextResponse.json({
      quote,
      holdings,
      poolDepth,
      poolOhlcvPoints: ohlcvLen,
      note: "Jupiter priceImpact/outAmount is the execution slippage view. Pool reserve_in_usd + OHLCV are separate CoinGecko depth context.",
      attribution: "Data provided by CoinGecko",
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "unavailable" },
      { status: 502 },
    );
  }
}
