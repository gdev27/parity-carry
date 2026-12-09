import type { Asset } from "./assets";
import type { FundingPayload, HyperliquidView, VelocityView } from "./types";

export function blankHyperliquid(error: string, source = "", windowStartMs = Date.now()): HyperliquidView {
  return {
    ok: false,
    error,
    source,
    timeMs: null,
    fundingRateHourly: null,
    annualized: null,
    averageAnnualized: null,
    latestPercentile: null,
    series: [],
    premiumAsReported: null,
    samples: 0,
    windowStartMs,
    formula: "",
  };
}

export function blankVelocity(error: string, source = ""): VelocityView {
  return {
    ok: false,
    error,
    source,
    timeMs: null,
    symbol: null,
    fundingRate: null,
    oraclePriceTwap: null,
    hourlyFraction: null,
    annualized: null,
    averageAnnualized: null,
    latestPercentile: null,
    series: [],
    formula: "",
  };
}

export function blankFunding(asset: Asset, error: string): FundingPayload {
  return {
    ok: false,
    error,
    asset,
    fetchedAt: new Date().toISOString(),
    hyperliquid: blankHyperliquid(error),
    velocity: blankVelocity(error),
    coingecko: { ok: false, error, source: "", rows: [], formula: "" },
    spot: { ok: false, usd: null, error, source: "" },
  };
}
