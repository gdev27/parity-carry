import { describe, expect, it } from "vitest";
import {
  annualizeHourly,
  crossedForwardStrike,
  crossSectionalPercentile,
  impliedRateLog,
  impliedRateSimple,
  syntheticForwardAtStrike,
  yearsToExpiry,
} from "./parity";

describe("syntheticForwardAtStrike", () => {
  it("uses K + (C - P)", () => {
    const F = syntheticForwardAtStrike(
      {
        strike: 100,
        callBid: 5,
        callAsk: 6,
        putBid: 3,
        putAsk: 4,
      },
      "mid",
    );
    expect(F).toBeCloseTo(100 + (5.5 - 3.5));
  });

  it("long executable uses call ask and put bid", () => {
    const F = syntheticForwardAtStrike(
      {
        strike: 100,
        callBid: 5,
        callAsk: 6,
        putBid: 3,
        putAsk: 4,
      },
      "longExecutable",
    );
    expect(F).toBeCloseTo(100 + (6 - 3));
  });
});

describe("crossedForwardStrike", () => {
  it("interpolates zero premium diff", () => {
    const x = crossedForwardStrike(
      [
        { strike: 90, callBid: 12, callAsk: 13, putBid: 2, putAsk: 3 },
        { strike: 110, callBid: 2, callAsk: 3, putBid: 12, putAsk: 13 },
      ],
      "mid",
    );
    expect(x).not.toBeNull();
    expect(x!.strike).toBeGreaterThan(90);
    expect(x!.strike).toBeLessThan(110);
  });
});

describe("rates", () => {
  it("log and simple", () => {
    const T = yearsToExpiry(Date.now() / 1000 + 365.25 * 86400);
    expect(T).toBeCloseTo(1, 1);
    expect(impliedRateLog(110, 100, 1)).toBeCloseTo(Math.log(1.1));
    expect(impliedRateSimple(110, 100, 1)).toBeCloseTo(0.1);
  });

  it("annualize hourly", () => {
    expect(annualizeHourly(0.0001)).toBeCloseTo(0.0001 * 24 * 365);
  });
});

describe("crossSectionalPercentile", () => {
  it("ranks value", () => {
    expect(crossSectionalPercentile(30, [10, 20, 30, 40, 50])).toBeCloseTo(60);
  });
});
