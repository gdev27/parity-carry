import { describe, expect, it } from "vitest";
import {
  ACT_365_25_MS,
  HOURLY_PERIODS_PER_YEAR,
  MS_PER_HOUR,
  annualizeHourlyFraction,
  buildSide,
  carryMinusFunding,
  indexFromPrints,
  nearestForward,
  ratesForForward,
  reportedFunding,
  selectExpiry,
  suggestSpotHedge,
  synthetic,
    usableQuote,
    usableSize,
  velocityHourlyFraction,
  yearFractionAct36525,
  zeroCrossings,
  type StrikeQuote,
} from "./parity";

function row(
  strike: number,
  callBid: number | null,
  callAsk: number | null,
  putBid: number | null,
  putAsk: number | null,
): StrikeQuote {
  return { strike, call: { bid: callBid, ask: callAsk }, put: { bid: putBid, ask: putAsk } };
}

describe("usable quotes", () => {
  it("drops a zero price or a zero size", () => {
    expect(usableQuote("0", "10")).toBeNull();
    expect(usableQuote("0.3", "0")).toBeNull();
    expect(usableQuote("0.3", "76.8")).toBe(0.3);
    expect(usableSize("76.8")).toBe(76.8);
    expect(usableSize("0")).toBeNull();
  });
});

describe("synthetics", () => {
  const quote = row(60, 0.3, 0.5, 0.6, 0.9);

  it("prices the long synthetic from the call ask and put bid", () => {
    expect(synthetic(quote, "long")).toBeCloseTo(0.5 - 0.6);
  });

  it("prices the short synthetic from the call bid and put ask", () => {
    expect(synthetic(quote, "short")).toBeCloseTo(0.3 - 0.9);
  });

  it("prices the mid synthetic from mids", () => {
    expect(synthetic(quote, "mid")).toBeCloseTo((0.3 + 0.5) / 2 - (0.6 + 0.9) / 2);
  });

  it("leaves the mid empty when a side of the market is missing", () => {
    expect(synthetic(row(60, null, 0.5, 0.6, 0.9), "mid")).toBeNull();
  });
});

describe("forward crossing", () => {
  it("interpolates the strike where call ask − put bid crosses zero", () => {
    const chain = [row(80, 3, 4, 2, 3), row(90, 1, 2, 4, 5)];
    expect(synthetic(chain[0], "long")).toBe(2);
    expect(synthetic(chain[1], "long")).toBe(-2);
    const [cross] = zeroCrossings(chain, "long");
    expect(cross.forward).toBe(85);
    expect(cross.lowerStrike).toBe(80);
    expect(cross.upperStrike).toBe(90);
  });

  it("uses call bid − put ask for the short crossing", () => {
    const chain = [row(80, 3, 4, 1, 2), row(90, 1, 2, 3, 4)];
    const [cross] = zeroCrossings(chain, "short");
    expect(synthetic(chain[0], "short")).toBe(1);
    expect(synthetic(chain[1], "short")).toBe(-3);
    expect(cross.forward).toBeCloseTo(80 + (1 / 4) * 10);
  });

  it("returns no forward when the synthetic does not change sign", () => {
    expect(zeroCrossings([row(80, 3, 4, 1, 2), row(90, 2, 3, 0.5, 1)], "long")).toEqual([]);
  });

  it("pins an exact zero synthetic to that strike", () => {
    const chainWithZero = [row(70, 2, 3, 1, 2), row(80, 1, 2, 2, 3)];
    expect(synthetic(chainWithZero[1], "long")).toBe(0);
    const crosses = zeroCrossings(chainWithZero, "long");
    expect(crosses).toHaveLength(1);
    expect(crosses[0].forward).toBe(80);
  });
});

describe("F = K + (C − P)", () => {
  it("uses the strike nearest the index", () => {
    const chain = [row(80, 3, 4, 1, 2), row(100, 1, 2, 3, 4)];
    const nearest = nearestForward(chain, "long", 96);
    expect(nearest?.strike).toBe(100);
    expect(nearest?.synthetic).toBe(-1);
    expect(nearest?.forward).toBe(99);
    expect(nearest?.rule).toBe("strike nearest the Derive index");
  });

  it("breaks an equal distance by the lower strike", () => {
    const chain = [row(90, 2, 3, 1, 2), row(110, 1, 2, 2, 3)];
    expect(nearestForward(chain, "long", 100)?.strike).toBe(90);
  });
});

describe("carry rates", () => {
  it("uses the log and simple ACT/365.25 definitions", () => {
    const rates = ratesForForward(110, 100, 1);
    expect(rates.continuous).toBeCloseTo(Math.log(1.1));
    expect(rates.simple).toBeCloseTo(0.1);
  });

  it("drops a non-positive forward or spot", () => {
    expect(ratesForForward(0, 100, 1)).toEqual({ continuous: null, simple: null });
    expect(ratesForForward(110, 0, 1)).toEqual({ continuous: null, simple: null });
  });

  it("keeps exactly one hour and drops anything shorter", () => {
    const now = 1_000_000_000_000;
    expect(yearFractionAct36525(now + MS_PER_HOUR, now).yearFraction).toBeCloseTo(MS_PER_HOUR / ACT_365_25_MS);
    expect(yearFractionAct36525(now + MS_PER_HOUR - 1, now)).toEqual({
      yearFraction: null,
      reason: "time to expiry is under 1 hour",
    });
  });

  it("does not invent a rate when the forward is missing", () => {
    const side = buildSide([row(80, 3, 4, 1, 2), row(90, 2, 3, 0.5, 1)], "long", 85, 0.1);
    expect(side.crossForward).toBeNull();
    expect(side.crossRates).toEqual({ continuous: null, simple: null });
  });
});

describe("expiry and index", () => {
  it("picks the nearest expiry that still has an hour of life", () => {
    const now = 1_000_000;
    const chosen = selectExpiry(
      [
        { date: "soon", expiryMs: now + 30 * 60 * 1000 },
        { date: "next", expiryMs: now + 2 * MS_PER_HOUR },
        { date: "later", expiryMs: now + 10 * MS_PER_HOUR },
      ],
      now,
      null,
    );
    expect(chosen?.date).toBe("next");
  });

  it("honors a requested expiry even when a nearer one exists", () => {
    const now = 1_000_000;
    const chosen = selectExpiry(
      [
        { date: "20261211", expiryMs: now + 2 * MS_PER_HOUR },
        { date: "20270129", expiryMs: now + 40 * MS_PER_HOUR },
      ],
      now,
      "20270129",
    );
    expect(chosen?.date).toBe("20270129");
  });

  it("takes the median of positive index prints", () => {
    expect(indexFromPrints([59.6, 0, 59.8, Number.NaN])).toEqual({ index: 59.7, distinct: 2 });
  });
});

describe("funding transforms", () => {
  it("annualizes an hourly fraction by 24 × 365", () => {
    expect(annualizeHourlyFraction(0.00001)).toBe(0.00001 * HOURLY_PERIODS_PER_YEAR);
    expect(annualizeHourlyFraction(Number.NaN)).toBeNull();
  });

  it("turns a Velocity record into an hourly fraction before annualizing", () => {
    const hourly = velocityHourlyFraction(0.001726625, 59.899245);
    expect(hourly).toBeCloseTo(0.001726625 / 59.899245);
    expect(annualizeHourlyFraction(hourly ?? Number.NaN)).toBeCloseTo((0.001726625 / 59.899245) * 24 * 365);
    expect(velocityHourlyFraction(0.01, 0)).toBeNull();
  });

  it("leaves a CoinGecko funding rate untouched", () => {
    expect(reportedFunding(0.00012)).toBe(0.00012);
    expect(reportedFunding(0.00012)).not.toBe(0.00012 * HOURLY_PERIODS_PER_YEAR);
  });

  it("subtracts annualized funding from the parity carry", () => {
    expect(carryMinusFunding(0.2, 0.05)).toBeCloseTo(0.15);
    expect(carryMinusFunding(null, 0.05)).toBeNull();
  });
});

describe("spot hedge suggestion", () => {
  it("buys spot when the forward is rich and sells spot when it is cheap", () => {
    expect(suggestSpotHedge(61, 60)).toBe("buy");
    expect(suggestSpotHedge(59, 60)).toBe("sell");
    expect(suggestSpotHedge(60, 60)).toBeNull();
    expect(suggestSpotHedge(null, 60)).toBeNull();
  });
});
