import { describe, expect, it } from "vitest";
import { usableSize } from "./parity";
import {
  buildRead,
  expiryDollars,
  jupiterImpactFraction,
  listTickets,
  simpleCarry,
  simpleDollars,
  simpleGapFraction,
  spotFillVersusIndex,
  summarizeBook,
  summarizeRates,
  tenorDays,
  tradableCoins,
  type SizedStrike,
} from "./read";

function level(
  strike: number,
  callBid: number | null,
  callBidSize: number | null,
  callAsk: number | null,
  callAskSize: number | null,
  putBid: number | null,
  putBidSize: number | null,
  putAsk: number | null,
  putAskSize: number | null,
): SizedStrike {
  return { strike, callBid, callAsk, callBidSize, callAskSize, putBid, putAsk, putBidSize, putAskSize };
}

const spot = 100;
const year = 0.1;
const notional = 10_000;

describe("cash gap", () => {
  it("turns a forward premium into dollars on the notional", () => {
    expect(simpleGapFraction(102, 100)).toBeCloseTo(0.02);
    expect(simpleDollars(0.02, 10_000)).toBeCloseTo(200);
    expect(simpleCarry(0.02, 0.1)).toBeCloseTo(0.2);
    expect(tenorDays(0.1)).toBeCloseTo(36.525);
  });

  it("leaves the dollar figure empty when the size is not positive", () => {
    expect(simpleDollars(0.02, 0)).toBeNull();
    expect(simpleGapFraction(0, 100)).toBeNull();
  });
});

describe("listed strike", () => {
  it("sells the richer short forward and sizes it at the smaller leg", () => {
    const tickets = listTickets(
      [
        level(100, 1.2, 10, 1.5, 8, 0.4, 5, 0.5, 4),
        level(100, 0.6, 50, 0.8, 40, 0.2, 30, 0.3, 40),
      ],
      spot,
    );
    expect(tickets.rich?.strike).toBe(100);
    expect(tickets.rich?.forward).toBeCloseTo(100.7);
    expect(tickets.rich?.quotedCoins).toBe(4);
    expect(tickets.rich?.lockedFraction).toBeCloseTo(0.007);
  });

  it("picks the higher sale when two strikes are quoted", () => {
    const tickets = listTickets(
      [
        level(100, 1, 4, 1.2, 4, 0.2, 4, 0.4, 4),
        level(105, 0.2, 8, 0.4, 8, 4.4, 8, 4.7, 6),
      ],
      spot,
    );
    expect(tickets.rich?.forward).toBeCloseTo(100.6);
    expect(tickets.rich?.strike).toBe(100);
    expect(tickets.cheap?.strike).toBe(105);
    expect(tickets.cheap?.forward).toBeCloseTo(101);
    expect(tickets.cheap?.quotedCoins).toBe(8);
  });

  it("ignores a listed forward that sits far from the fair forward", () => {
    const tickets = listTickets(
      [
        level(100, 1, 4, 1.2, 4, 0.2, 4, 0.4, 4),
        level(200, 50, 4, 55, 4, 1, 4, 1, 4),
      ],
      spot,
      101,
    );
    expect(tickets.rich?.strike).toBe(100);
    expect(tickets.rich?.forward).toBeCloseTo(100.6);
  });

  it("drops a strike that has a price and no size", () => {
    const tickets = listTickets([level(100, 2, null, 2.2, 5, 0.4, 5, 0.6, null)], spot);
    expect(tickets.rich).toBeNull();
    expect(tickets.cheap?.quotedCoins).toBe(5);
  });

  it("caps the trade at the quoted size", () => {
    expect(tradableCoins(10_000, 100, 4)).toBe(4);
    expect(tradableCoins(10_000, 100, 500)).toBe(100);
    expect(expiryDollars(100, 4, 0.01, 10_000)).toBeCloseTo(4);
  });
});

describe("the read", () => {
  const venues = [
    { id: "hyperliquid" as const, latest: 0.04, average: 0.05 },
    { id: "velocity" as const, latest: 0.01, average: 0.02 },
  ];

  it("locks the short forward when it still clears 24h funding", () => {
    const read = buildRead({
      spot,
      midForward: 102,
      yearFraction: year,
      notional,
      rows: [level(100, 2, 200, 2.4, 200, 0.4, 200, 1, 200)],
      venues,
    });
    expect(read.stance).toBe("options-rich");
    expect(read.recommendSpot).toBe("buy");
    expect(read.venueId).toBe("velocity");
    expect(read.lockedDollars).toBeCloseTo(100);
    expect(read.breakevenAnnualized).toBeCloseTo(0.1);
    expect(read.breakevenSense).toBe("above");
    expect(read.shortTenor).toBe(false);
    const average = read.projections.find((row) => row.key === "average");
    expect(average?.fundingDollars).toBeCloseTo(20);
    expect(average?.advantageDollars).toBeCloseTo(80);
    const zero = read.projections.find((row) => row.key === "zero");
    expect(zero?.advantageDollars).toBeCloseTo(100);
    expect(read.projections.every((row) => row.key === "zero" || row.fundingDollars != null)).toBe(true);
    expect(new Set(read.projections.map((row) => row.advantageDollars)).size).toBeGreaterThan(1);
  });

  it("keeps the locked dollars the same across funding guesses", () => {
    const read = buildRead({
      spot,
      midForward: 102,
      yearFraction: year,
      notional,
      rows: [level(100, 2, 200, 2.4, 200, 0.4, 200, 1, 200)],
      venues,
    });
    for (const row of read.projections) {
      expect(row.advantageDollars! + row.fundingDollars!).toBeCloseTo(read.lockedDollars!);
    }
  });

  it("says the forward does not clear funding when the short sale is inside the funding rate", () => {
    const read = buildRead({
      spot,
      midForward: 102,
      yearFraction: year,
      notional,
      rows: [level(100, 0.3, 50, 0.5, 50, 0.05, 50, 0.1, 50)],
      venues: [{ id: "hyperliquid", latest: 0.04, average: 0.05 }],
    });
    expect(read.ticket?.forward).toBeCloseTo(100.2);
    expect(read.yearlyCarry).toBeCloseTo(0.02);
    expect(read.stance).toBe("spread-eats");
    expect(read.recommendSpot).toBeNull();
  });

  it("buys the cheap forward when that purchase is still inside funding", () => {
    const read = buildRead({
      spot,
      midForward: 98,
      yearFraction: year,
      notional,
      rows: [level(100, 0.2, 200, 0.4, 200, 1.2, 200, 1.6, 200)],
      venues: [{ id: "hyperliquid", latest: 0.04, average: 0.05 }],
    });
    expect(read.stance).toBe("options-cheap");
    expect(read.recommendSpot).toBe("sell");
    expect(read.ticket?.forward).toBeCloseTo(99.2);
    expect(read.lockedDollars).toBeCloseTo(80);
    expect(read.breakevenSense).toBe("below");
    expect(read.breakevenAnnualized).toBeCloseTo(-0.08);
    const average = read.projections.find((row) => row.key === "average");
    expect(average?.fundingDollars).toBeCloseTo(-50);
    expect(average?.advantageDollars).toBeCloseTo(130);
  });

  it("flags a tenor under seven days", () => {
    const read = buildRead({
      spot,
      midForward: 101,
      yearFraction: 3 / 365.25,
      notional,
      rows: [level(100, 1.2, 100, 1.4, 100, 0.1, 100, 0.3, 100)],
      venues: [{ id: "hyperliquid", latest: 0, average: 0 }],
    });
    expect(read.shortTenor).toBe(true);
    expect(read.tenorDays).toBeCloseTo(3);
  });

  it("does not invent a trade when the book has no size", () => {
    const read = buildRead({
      spot,
      midForward: 102,
      yearFraction: year,
      notional,
      rows: [level(100, 2, null, 2.4, null, 0.4, null, 1, null)],
      venues,
    });
    expect(read.ticket).toBeNull();
    expect(read.lockedDollars).toBeNull();
    expect(read.recommendSpot).toBeNull();
    expect(read.stance).toBe("unknown");
  });

  it("caps locked dollars at the coins the book can take", () => {
    const read = buildRead({
      spot,
      midForward: 102,
      yearFraction: year,
      notional,
      rows: [level(100, 2, 4, 2.4, 4, 0.4, 4, 1, 4)],
      venues: [{ id: "hyperliquid", latest: 0.01, average: 0.01 }],
    });
    expect(read.bookCapsSize).toBe(true);
    expect(read.coinsTradable).toBe(4);
    expect(read.lockedDollars).toBeCloseTo(4);
  });
});

describe("book summary", () => {
  it("reports the executable percent of spot for a rich book", () => {
    const summary = summarizeBook(
      [
        level(90, 13, 5, 14, 5, 1, 5, 2, 5),
        level(110, 1, 5, 2, 5, 8, 5, 12, 5),
      ],
      spot,
      year,
    );
    expect(summary.side).toBe("rich");
    expect(summary.strike).toBe(90);
    expect(summary.quotedCoins).toBe(5);
    expect(summary.executablePercent).toBeGreaterThan(0);
    expect(summary.days).toBeCloseTo(36.525);
  });
});

describe("funding window", () => {
  const now = 1_700_000_000_000;

  it("averages the window and places the latest print inside it", () => {
    const summary = summarizeRates(
      [
        { timeMs: now - 3 * 60 * 60 * 1000, annualized: 0.1 },
        { timeMs: now - 2 * 60 * 60 * 1000, annualized: 0.2 },
        { timeMs: now - 60 * 60 * 1000, annualized: 0.4 },
      ],
      now,
    );
    expect(summary.averageAnnualized).toBeCloseTo(0.7 / 3);
    expect(summary.latest?.annualized).toBeCloseTo(0.4);
    expect(summary.latestPercentile).toBeCloseTo(1);
    expect(summary.series).toHaveLength(3);
  });

  it("keeps the last print in an hour and drops anything older than a day", () => {
    const hour = Math.floor(now / (60 * 60 * 1000)) * 60 * 60 * 1000;
    const summary = summarizeRates(
      [
        { timeMs: hour - 48 * 60 * 60 * 1000, annualized: 9 },
        { timeMs: hour + 5 * 60 * 1000, annualized: 0.1 },
        { timeMs: hour + 10 * 60 * 1000, annualized: 0.3 },
      ],
      now,
    );
    expect(summary.series).toEqual([{ timeMs: hour + 10 * 60 * 1000, annualized: 0.3 }]);
    expect(summary.averageAnnualized).toBeCloseTo(0.2);
    expect(summary.latestPercentile).toBeCloseTo(1);
  });

  it("returns an empty summary when the window has no prints", () => {
    expect(summarizeRates([], now)).toEqual({
      latest: null,
      averageAnnualized: null,
      latestPercentile: null,
      series: [],
    });
  });
});

describe("spot fill", () => {
  it("counts only the adverse distance from the index, and the fill already includes impact", () => {
    const buy = spotFillVersusIndex({
      side: "buy",
      inAmount: 1010,
      outAmount: 10,
      index: 100,
      lockedDollars: 5,
    });
    expect(buy.price).toBeCloseTo(101);
    expect(buy.adverseDollars).toBeCloseTo(10);
    expect(buy.usesUpLock).toBe(true);

    const inside = spotFillVersusIndex({
      side: "buy",
      inAmount: 990,
      outAmount: 10,
      index: 100,
      lockedDollars: 5,
    });
    expect(inside.adverseDollars).toBe(0);
    expect(inside.usesUpLock).toBe(false);
    expect(jupiterImpactFraction("0.01")).toBeCloseTo(0.01);
    expect(jupiterImpactFraction("nope")).toBeNull();
  });
});

describe("usable size", () => {
  it("keeps a positive size and drops zero", () => {
    expect(usableSize("4.5")).toBe(4.5);
    expect(usableSize("0")).toBeNull();
    expect(usableSize(null)).toBeNull();
  });
});
