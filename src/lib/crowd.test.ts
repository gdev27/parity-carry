import { describe, expect, it } from "vitest";
import { gapLargerThanLock, indexGapDollars, readMemoText, summarizePrints } from "./crowd";
import type { CoingeckoRow } from "./types";

function row(partial: Partial<CoingeckoRow>): CoingeckoRow {
  return {
    market: "Venue",
    symbol: "SOL-PERP",
    contractType: "perpetual",
    fundingRateAsReported: 0.0001,
    index: 100,
    price: "100",
    openInterest: 1,
    volume24h: null,
    spread: null,
    oiPercentileCrossSection: null,
    ...partial,
  };
}

describe("CoinGecko crowd", () => {
  it("counts prints, positive funding, and the open-interest leader", () => {
    const summary = summarizePrints([
      row({ market: "Small", openInterest: 10, fundingRateAsReported: -0.01 }),
      row({ market: "Large", openInterest: 90, fundingRateAsReported: 0.02, symbol: "SOLUSDT" }),
      row({ market: "Flat", openInterest: 5, fundingRateAsReported: 0 }),
    ]);
    expect(summary.count).toBe(3);
    expect(summary.positive).toBe(1);
    expect(summary.leader?.market).toBe("Large");
    expect(summary.leader?.fundingRateAsReported).toBe(0.02);
  });

  it("flags when the spot gap is larger than the lock and stays quiet when a side is missing", () => {
    const gap = indexGapDollars(100, 101, 10_000);
    expect(gap).toBeCloseTo(100);
    expect(gapLargerThanLock(gap, 40)).toBe(true);
    expect(gapLargerThanLock(gap, 100)).toBe(false);
    expect(indexGapDollars(null, 101, 10_000)).toBeNull();
    expect(gapLargerThanLock(null, 40)).toBe(false);
  });

  it("writes a memo that names the inputs and is not a trade", () => {
    const text = readMemoText({
      asset: "SOL",
      expiry: "2026-12-19",
      forward: 101.2,
      lockedDollars: 40,
      hyperliquidAverage: 0.12,
      velocityAverage: 0.08,
      leader: "Binance",
      at: "2026-12-09T00:00:00.000Z",
    });
    expect(text).toContain("not a trade");
    expect(text).toContain("oiLeader=Binance");
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(500);
  });
});
