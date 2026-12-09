import type { CoingeckoRow } from "./types";

export interface CrowdLeader {
  market: string;
  symbol: string;
  openInterest: number;
  fundingRateAsReported: number | null;
}

export interface CrowdPrint {
  count: number;
  positive: number;
  leader: CrowdLeader | null;
}

export function summarizePrints(rows: CoingeckoRow[]): CrowdPrint {
  const positive = rows.filter((row) => row.fundingRateAsReported != null && row.fundingRateAsReported > 0).length;
  const ranked = rows
    .filter((row): row is CoingeckoRow & { openInterest: number } => row.openInterest != null && row.openInterest > 0)
    .sort((left, right) => right.openInterest - left.openInterest || left.market.localeCompare(right.market));
  const top = ranked[0];
  return {
    count: rows.length,
    positive,
    leader: top
      ? {
          market: top.market,
          symbol: top.symbol,
          openInterest: top.openInterest,
          fundingRateAsReported: top.fundingRateAsReported,
        }
      : null,
  };
}

/** Dollar gap between two spots on a notional. Null when either spot is missing. */
export function indexGapDollars(index: number | null, spot: number | null, notional: number): number | null {
  if (index == null || spot == null || !(index > 0) || !(spot > 0) || !(notional > 0)) return null;
  if (!Number.isFinite(index) || !Number.isFinite(spot) || !Number.isFinite(notional)) return null;
  return (Math.abs(spot - index) / index) * notional;
}

export function gapLargerThanLock(gapDollars: number | null, lockedDollars: number | null): boolean {
  if (gapDollars == null || lockedDollars == null) return false;
  return gapDollars > lockedDollars;
}

export function readMemoText(input: {
  asset: string;
  expiry: string | null;
  forward: number | null;
  lockedDollars: number | null;
  hyperliquidAverage: number | null;
  velocityAverage: number | null;
  leader: string | null;
  at: string;
}): string {
  const parts = [
    "ParityCarry read RECORD (not a trade)",
    `asset=${input.asset}`,
    `expiry=${input.expiry ?? "none"}`,
    `forward=${input.forward ?? "none"}`,
    `lockUsd=${input.lockedDollars ?? "none"}`,
    `hl24h=${input.hyperliquidAverage ?? "none"}`,
    `velocity24h=${input.velocityAverage ?? "none"}`,
    `oiLeader=${input.leader ?? "none"}`,
    `at=${input.at}`,
  ];
  const text = parts.join(" | ");
  return new TextEncoder().encode(text).length > 500 ? text.slice(0, 500) : text;
}
