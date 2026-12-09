import type { Asset } from "@/lib/assets";
import type { ReadResult, VenueId } from "@/lib/read";
import { coins, daysLabel, money, pct } from "./format";

const VENUE_NAME: Record<VenueId, string> = {
  hyperliquid: "Hyperliquid",
  velocity: "Velocity",
};

export function venueName(id: VenueId | null | undefined): string {
  if (!id) return "Perp";
  return VENUE_NAME[id];
}

function clean(parts: Array<string | null | undefined | false>): string {
  return parts.filter((part): part is string => Boolean(part)).join(" ");
}

export function readHeadline(asset: Asset, when: string, notional: number, read: ReadResult): string {
  if (!read.notionalValid) return "Enter a size in dollars. Every cash figure on the page uses that size.";
  if (read.direction === "flat") {
    return `${asset} options expiring ${when} sit on spot. There is no gap to lock.`;
  }
  if (read.direction === "unknown" || read.midGapFraction == null) {
    return `${asset} has no forward to set against spot for ${when}.`;
  }

  const where = read.midGapFraction > 0 ? "above" : "below";
  const distance = `${pct(Math.abs(read.midGapFraction))} ${where} spot`;
  const lead = read.shortTenor
    ? `Only ${daysLabel(read.tenorDays)} remain. ${asset} options expiring ${when} put the coin ${distance}.`
    : `${asset} options expiring ${when} put the coin ${distance}.`;
  const onSize =
    read.midDollarsOnNotional == null
      ? null
      : `On ${money(notional)} that is ${money(Math.abs(read.midDollarsOnNotional))} by expiry.`;

  if (read.ticket == null || read.lockedDollars == null) {
    return clean([lead, onSize, "The book does not show a size on both legs, so there is no trade to size."]);
  }
  if (read.lockedFraction != null && read.lockedFraction <= 0) {
    return clean([lead, onSize, "After the spread, that forward no longer clears spot. Nothing is locked."]);
  }

  const coinText =
    read.coinsTradable == null ? null : `${coins(read.coinsTradable)} ${asset}`;
  const after = read.bookCapsSize && read.tradableNotional != null
    ? `The quote only supports ${coinText}, about ${money(read.tradableNotional)}. After the spread, ${money(read.lockedDollars)} of the gap is still there at that size.`
    : `After the spread, ${money(read.lockedDollars)} of that is still there${coinText ? `, in up to ${coinText} of quoted size` : ""}.`;

  return clean([lead, onSize, after, fundingSentence(read)]);
}

function fundingSentence(read: ReadResult): string | null {
  const venue = venueName(read.venueId);
  const held = read.comparisonSource === "latest" ? "latest print" : "24h average";
  if (read.comparisonFunding == null) {
    return "Perp funding is missing, so this gap is not compared with a funding rate.";
  }
  if (read.stance === "spread-eats") {
    return `The forward you can trade does not clear ${venue} funding at its ${held}. This book does not leave a trade.`;
  }
  if (read.stance !== "options-rich" && read.stance !== "options-cheap") return null;
  const average = read.projections.find((row) => row.key === "average") ?? read.projections.find((row) => row.key === "latest");
  if (average?.fundingDollars == null || average.advantageDollars == null) return null;
  const perp =
    average.fundingDollars >= 0
      ? `earn about ${money(average.fundingDollars)}`
      : `pay about ${money(Math.abs(average.fundingDollars))}`;
  const edge =
    average.advantageDollars >= 0
      ? `The option lock is larger by about ${money(average.advantageDollars)}, and that difference is not locked.`
      : `The matching perp would come out ahead by about ${money(Math.abs(average.advantageDollars))} if that funding holds.`;
  return `A matching ${venue} perp would ${perp} over this life if funding stays at its ${held}. ${edge}`;
}

export function breakevenLine(read: ReadResult): string | null {
  if (read.breakevenAnnualized == null) return null;
  if (read.stance !== "options-rich" && read.stance !== "options-cheap") return null;
  const rate = pct(read.breakevenAnnualized);
  if (read.breakevenSense === "above") {
    return `Funding has to average above ${rate} a year for the rest of this expiry before the perp pays more than the option lock.`;
  }
  return `Funding has to average below ${rate} a year for the rest of this expiry before the perp long earns more than this discount.`;
}

export function tenorNote(read: ReadResult): string | null {
  if (!read.shortTenor) return null;
  return `Only ${daysLabel(read.tenorDays)} left, so a yearly rate would be misleading. Use the cash gap.`;
}

export function ticketLine(asset: Asset, when: string, read: ReadResult): string | null {
  if (!read.ticket || read.coinsTradable == null || !read.recommendSpot) return null;
  const strike = coins(read.ticket.strike, 4);
  const listed = `${coins(read.ticket.quotedCoins)} ${asset}`;
  const spot = `${coins(read.coinsTradable)} ${asset}`;
  if (read.direction === "rich") {
    return `Sell the ${when} ${strike} call and buy the ${strike} put, for up to ${listed}. Buy ${spot} spot against it.`;
  }
  return `Buy the ${when} ${strike} call and sell the ${strike} put, for up to ${listed}. Sell ${spot} spot against it.`;
}

export function ticketNote(read: ReadResult): string {
  if (read.direction === "flat" || read.stance === "flat") {
    return "The forward sits on spot, so there is no side to suggest.";
  }
  if (read.recommendSpot) {
    return "This is the option recipe. Parity Carry does not send a Derive order. The swap below is only the spot leg.";
  }
  if (read.stance === "spread-eats" || (read.lockedFraction != null && read.lockedFraction <= 0)) {
    return "No spot side is suggested. The listed market does not leave a gap you can lock against funding.";
  }
  if (read.ticket == null) return "No listed strike has a size on both legs.";
  return "Funding is missing, so the spot side stays unset.";
}

export function stanceLabel(read: ReadResult): string {
  return markWord(read).word;
}

export function markWord(read: ReadResult): { word: string; tone: string } {
  if (read.stance === "options-rich" || read.stance === "options-cheap") return { word: "Trade", tone: "trade" };
  if (read.stance === "flat") return { word: "Flat", tone: "flat" };
  if (read.stance === "unknown") return { word: "Incomplete", tone: "unknown" };
  return { word: "No trade", tone: "no" };
}

export function verdictLine(asset: Asset, read: ReadResult): string {
  if (!read.notionalValid) return "Enter a size in dollars. Every cash figure uses it.";
  if (read.direction === "flat") return "The forward sits on spot. There is no side to take.";
  if (read.direction === "unknown" || read.midGapFraction == null) return "There is no forward to set against spot.";
  if (read.ticket == null || read.lockedDollars == null) return "The book has no size on both legs.";
  if (read.lockedFraction != null && read.lockedFraction <= 0) {
    return "The spread takes the gap. Nothing is left to lock.";
  }
  if (read.stance === "spread-eats") {
    return `A lock remains, and it does not clear ${venueName(read.venueId)} funding.`;
  }
  if (read.recommendSpot && read.ticket && read.coinsTradable != null) {
    const strike = coins(read.ticket.strike, 2);
    const size = `${coins(read.coinsTradable)} ${asset}`;
    const recipe =
      read.direction === "rich"
        ? `Sell the ${strike} call, buy the ${strike} put, and buy ${size}.`
        : `Buy the ${strike} call, sell the ${strike} put, and sell ${size}.`;
    return read.lockedDollars != null ? `${recipe} ${money(read.lockedDollars)} stays locked after the spread.` : recipe;
  }
  return "Funding is missing, so this is only the option gap.";
}

export function advantageText(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value > 0) return `${money(value)} ahead`;
  if (value < 0) return `${money(Math.abs(value))} behind`;
  return "Even";
}

export function percentileLine(percentile: number | null, samples: number): string | null {
  if (percentile == null || !Number.isFinite(percentile)) return null;
  if (percentile >= 0.999) return "The latest hour is the high of this window.";
  if (samples > 1 && percentile <= 1 / samples + 1e-9) return "The latest hour is the low of this window.";
  return `The latest hour sits at the ${pct(percentile, 0)} mark of this window.`;
}
