import { NextRequest, NextResponse } from "next/server";
import { derivativesTickers, simplePrice } from "@/lib/coingecko";
import { listOptions, optionTickers, toYyyymmdd } from "@/lib/derive";
import { hyperliquidFunding, velocityFunding } from "@/lib/funding";
import {
  crossedForwardStrike,
  crossSectionalPercentile,
  impliedRateLog,
  impliedRateSimple,
  syntheticForwardAtStrike,
  yearsToExpiry,
  type SideQuotes,
} from "@/lib/parity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CG: Record<string, { id: string; hl: string; velocity: string }> = {
  SOL: { id: "solana", hl: "SOL", velocity: "SOL-PERP" },
  ETH: { id: "ethereum", hl: "ETH", velocity: "ETH-PERP" },
  BTC: { id: "bitcoin", hl: "BTC", velocity: "BTC-PERP" },
};

export async function GET(req: NextRequest) {
  const currency = (req.nextUrl.searchParams.get("currency") ?? "SOL").toUpperCase();
  const meta = CG[currency];
  if (!meta) return NextResponse.json({ error: "Unsupported" }, { status: 400 });

  try {
    const [prices, instruments] = await Promise.all([
      simplePrice([meta.id]),
      listOptions(currency),
    ]);
    const spot = prices[meta.id]?.usd;
    if (!(spot && spot > 0)) {
      return NextResponse.json({ error: "Spot unavailable" }, { status: 502 });
    }

    const now = Date.now() / 1000;
    const expiries = [
      ...new Set(
        instruments
          .map((i) => i.option_details?.expiry)
          .filter((e): e is number => typeof e === "number" && e > now + 3600),
      ),
    ].sort((a, b) => a - b);
    if (!expiries.length) {
      return NextResponse.json({ error: "No live Derive expiries" }, { status: 502 });
    }
    const expiryUnix = expiries[0];
    const T = yearsToExpiry(expiryUnix, now);
    const tickers = await optionTickers(currency, toYyyymmdd(expiryUnix));

    const byStrike = new Map<number, SideQuotes>();
    let deriveIndex: number | null = null;
    for (const inst of instruments) {
      const od = inst.option_details;
      if (!od || od.expiry !== expiryUnix) continue;
      const t = tickers[inst.instrument_name];
      if (!t) continue;
      if (t.I != null) deriveIndex = Number(t.I);
      const strike = Number(od.strike);
      const row = byStrike.get(strike) ?? {
        strike,
        callBid: null,
        callAsk: null,
        putBid: null,
        putAsk: null,
      };
      if (od.option_type === "C") {
        row.callBid = t.b != null ? Number(t.b) : null;
        row.callAsk = t.a != null ? Number(t.a) : null;
      } else {
        row.putBid = t.b != null ? Number(t.b) : null;
        row.putAsk = t.a != null ? Number(t.a) : null;
      }
      byStrike.set(strike, row);
    }
    const quotes = [...byStrike.values()].sort((a, b) => a.strike - b.strike);

    const modes = ["mid", "longExecutable", "shortExecutable"] as const;
    const crossed = Object.fromEntries(
      modes.map((m) => [m, crossedForwardStrike(quotes, m)]),
    );
    const nearestStrike =
      quotes.reduce((best, q) =>
        Math.abs(q.strike - spot) < Math.abs(best.strike - spot) ? q : best,
      ).strike;
    const nearest = quotes.find((q) => q.strike === nearestStrike)!;
    const specForwards = Object.fromEntries(
      modes.map((m) => [m, syntheticForwardAtStrike(nearest, m)]),
    );

    const rateBlock = (F: number | null) =>
      F == null
        ? null
        : {
            F,
            log: impliedRateLog(F, spot, T),
            simple: impliedRateSimple(F, spot, T),
          };

    const lookbackHours = Math.max(1, Math.ceil(T * 365.25 * 24));
    const startMs = Date.now() - lookbackHours * 3600_000;

    const [hl, vel, derivs] = await Promise.all([
      hyperliquidFunding(meta.hl, startMs).catch((e: Error) => ({ error: e.message })),
      velocityFunding(meta.velocity, lookbackHours).catch((e: Error) => ({ error: e.message })),
      derivativesTickers(meta.id).catch(() => [] as Awaited<ReturnType<typeof derivativesTickers>>),
    ]);

    const ois = (Array.isArray(derivs) ? derivs : []).map((d) => d.open_interest);
    const board = (Array.isArray(derivs) ? derivs : []).slice(0, 25).map((d) => ({
      market: d.market,
      symbol: d.symbol,
      exchange_id: d.exchange_id,
      price: d.price,
      funding_rate_raw: d.funding_rate,
      open_interest: d.open_interest,
      volume_24h: d.volume_24h,
      spread: d.spread,
      oiPercentileCrossSection: crossSectionalPercentile(d.open_interest, ois),
    }));

    const indexGapBps =
      deriveIndex != null && deriveIndex > 0
        ? (Math.abs(spot - deriveIndex) / spot) * 10_000
        : null;

    const longF = crossed.longExecutable
      ? crossed.longExecutable.strike
      : specForwards.longExecutable;
    const longRates = rateBlock(typeof longF === "number" ? longF : null);
    const hlRealized =
      hl && "realizedSum" in hl ? (hl.realizedSum / Math.max(T, 1e-9)) : null;
    // compare annualized log rate vs annualized realized funding over window
    const spreadVsHl =
      longRates?.log != null && hl && "realizedSum" in hl
        ? longRates.log - annualizeFromSum(hl.realizedSum, T)
        : null;

    return NextResponse.json({
      currency,
      spot,
      deriveIndex,
      indexGapBps,
      indexGapWarning: indexGapBps != null && indexGapBps > 50,
      expiryUnix,
      T,
      lookbackHours,
      crossed,
      nearestStrike,
      specForwardsAtNearestStrike: specForwards,
      rates: {
        longExecutable: rateBlock(
          crossed.longExecutable?.strike ?? specForwards.longExecutable,
        ),
        shortExecutable: rateBlock(
          crossed.shortExecutable?.strike ?? specForwards.shortExecutable,
        ),
        mid: rateBlock(crossed.mid?.strike ?? specForwards.mid),
      },
      funding: { hyperliquid: hl, driftVelocity: vel },
      spread: {
        impliedMinusHlAnnualized: spreadVsHl,
        note: "Implied forward log rate minus funding annualized from realized sum over matching lookback T. Past funding ≠ forecast.",
      },
      derivativesBoard: board,
      oiPercentileNote:
        "OI percentile is cross-sectional across CoinGecko perpetual tickers returned for this coin — not a historical time-series percentile.",
      attribution: "Data provided by CoinGecko",
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "unavailable" },
      { status: 502 },
    );
  }
}

function annualizeFromSum(realizedSumOverWindow: number, Tyears: number) {
  if (!(Tyears > 0)) return null;
  // realizedSum is sum of hourly fractions over the window ≈ total return over T
  // annualize: sum / T
  return realizedSumOverWindow / Tyears;
}
