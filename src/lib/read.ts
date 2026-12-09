import { buildSide, type StrikeQuote } from "./parity";

/** A mid gap inside this band of spot is treated as flat. */
export const FLAT_GAP = 0.0005;
export const SHORT_TENOR_DAYS = 7;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type TradeSide = "rich" | "cheap";
export type Direction = TradeSide | "flat" | "unknown";
export type Stance = "options-rich" | "options-cheap" | "spread-eats" | "flat" | "unknown";
export type VenueId = "hyperliquid" | "velocity";
export type FundingSource = "average" | "latest";

export interface SizedStrike {
  strike: number;
  callBid: number | null;
  callAsk: number | null;
  callBidSize: number | null;
  callAskSize: number | null;
  putBid: number | null;
  putAsk: number | null;
  putBidSize: number | null;
  putAskSize: number | null;
}

export interface ListedTicket {
  side: TradeSide;
  strike: number;
  forward: number;
  /** (forward − spot) / spot for the forward you can trade. */
  gapFraction: number;
  /** Profit versus spot as a fraction of spot. Negative when the spread crosses through spot. */
  lockedFraction: number;
  quotedCoins: number;
}

export interface BookSummary {
  side: TradeSide | null;
  strike: number | null;
  executablePercent: number | null;
  quotedCoins: number | null;
  days: number | null;
}

export interface VenueInput {
  id: VenueId;
  latest: number | null;
  average: number | null;
}

export interface VenueScore {
  id: VenueId;
  fundingUsed: number | null;
  source: FundingSource | null;
  advantage: number | null;
  recommended: boolean;
}

export interface Projection {
  key: "latest" | "average" | "zero";
  fundingAnnualized: number | null;
  /** What the perp aligned with this trade would receive. Negative means that perp pays. */
  fundingDollars: number | null;
  advantageDollars: number | null;
}

export interface ReadInput {
  spot: number | null;
  midForward: number | null;
  yearFraction: number | null;
  notional: number;
  rows: SizedStrike[];
  venues: VenueInput[];
}

export interface ReadResult {
  notionalValid: boolean;
  tenorDays: number | null;
  shortTenor: boolean;
  direction: Direction;
  stance: Stance;
  ticket: ListedTicket | null;
  coinsWanted: number | null;
  coinsTradable: number | null;
  bookCapsSize: boolean;
  tradableNotional: number | null;
  midGapFraction: number | null;
  midDollarsOnNotional: number | null;
  lockedFraction: number | null;
  lockedDollars: number | null;
  yearlyCarry: number | null;
  breakevenAnnualized: number | null;
  breakevenSense: "above" | "below" | null;
  venueId: VenueId | null;
  comparisonFunding: number | null;
  comparisonSource: FundingSource | null;
  venues: VenueScore[];
  projections: Projection[];
  recommendSpot: "buy" | "sell" | null;
}

export interface RateSample {
  timeMs: number;
  annualized: number;
}

export interface RateSummary {
  latest: RateSample | null;
  averageAnnualized: number | null;
  latestPercentile: number | null;
  series: RateSample[];
}

export interface SpotFill {
  price: number | null;
  coins: number | null;
  /** Signed coin price minus the index. */
  priceDelta: number | null;
  /** Dollars the fill gives up versus the index, on the quoted coins. A better fill is zero. */
  adverseDollars: number | null;
  usesUpLock: boolean;
}

export function tenorDays(yearFraction: number | null): number | null {
  if (yearFraction == null || !Number.isFinite(yearFraction) || !(yearFraction > 0)) return null;
  return yearFraction * 365.25;
}

export function isShortTenor(yearFraction: number | null): boolean {
  const days = tenorDays(yearFraction);
  return days != null && days < SHORT_TENOR_DAYS;
}

export function simpleGapFraction(forward: number | null, spot: number | null): number | null {
  if (forward == null || spot == null || !Number.isFinite(forward) || !Number.isFinite(spot)) return null;
  if (!(forward > 0) || !(spot > 0)) return null;
  return (forward - spot) / spot;
}

export function simpleDollars(gapFraction: number | null, notional: number | null): number | null {
  if (gapFraction == null || notional == null || !Number.isFinite(gapFraction) || !Number.isFinite(notional)) return null;
  if (!(notional > 0)) return null;
  return gapFraction * notional;
}

export function simpleCarry(gapFraction: number | null, yearFraction: number | null): number | null {
  if (gapFraction == null || yearFraction == null || !Number.isFinite(gapFraction) || !Number.isFinite(yearFraction)) return null;
  if (!(yearFraction > 0)) return null;
  return gapFraction / yearFraction;
}

export function directionFromMid(midForward: number | null, spot: number | null): Direction {
  const gap = simpleGapFraction(midForward, spot);
  if (gap == null) return "unknown";
  if (Math.abs(gap) < FLAT_GAP) return "flat";
  return gap > 0 ? "rich" : "cheap";
}

function positiveSize(size: number | null): number | null {
  if (size == null || !Number.isFinite(size) || !(size > 0)) return null;
  return size;
}

function minSize(left: number | null, right: number | null): number | null {
  const a = positiveSize(left);
  const b = positiveSize(right);
  if (a == null || b == null) return null;
  return Math.min(a, b);
}

function toStrikeQuotes(rows: SizedStrike[]): StrikeQuote[] {
  return rows.map((row) => ({
    strike: row.strike,
    call: { bid: row.callBid, ask: row.callAsk },
    put: { bid: row.putBid, ask: row.putAsk },
  }));
}

interface Candidate {
  strike: number;
  forward: number;
  coins: number;
}

function shortCandidate(row: SizedStrike): Candidate | null {
  if (row.callBid == null || row.putAsk == null || !(row.callBid > 0) || !(row.putAsk > 0)) return null;
  const coins = minSize(row.callBidSize, row.putAskSize);
  if (coins == null) return null;
  const forward = row.strike + (row.callBid - row.putAsk);
  if (!(forward > 0)) return null;
  return { strike: row.strike, forward, coins };
}

function longCandidate(row: SizedStrike): Candidate | null {
  if (row.callAsk == null || row.putBid == null || !(row.callAsk > 0) || !(row.putBid > 0)) return null;
  const coins = minSize(row.callAskSize, row.putBidSize);
  if (coins == null) return null;
  const forward = row.strike + (row.callAsk - row.putBid);
  if (!(forward > 0)) return null;
  return { strike: row.strike, forward, coins };
}

function pickCandidate(candidates: Candidate[], anchor: number | null, preferHigher: boolean, spot: number): Candidate | null {
  if (candidates.length === 0) return null;
  const band = anchor != null && anchor > 0 ? anchor * 0.1 : null;
  const near =
    band == null ? candidates : candidates.filter((item) => Math.abs(item.forward - (anchor as number)) <= band);
  const pool = near.length > 0 ? near : candidates;
  return pool.reduce((best, item) => {
    if (item.forward !== best.forward) {
      const better = preferHigher ? item.forward > best.forward : item.forward < best.forward;
      return better ? item : best;
    }
    if (item.coins !== best.coins) return item.coins > best.coins ? item : best;
    return Math.abs(item.strike - spot) < Math.abs(best.strike - spot) ? item : best;
  });
}

/** `anchor` is the fair forward. Strikes more than 10% away from it are ignored when a nearer quote exists. */
export function listTickets(
  rows: SizedStrike[],
  spot: number | null,
  anchor: number | null = null,
): { rich: ListedTicket | null; cheap: ListedTicket | null } {
  if (spot == null || !(spot > 0)) return { rich: null, cheap: null };
  const shorts: Candidate[] = [];
  const longs: Candidate[] = [];
  for (const row of rows) {
    const short = shortCandidate(row);
    const long = longCandidate(row);
    if (short) shorts.push(short);
    if (long) longs.push(long);
  }
  const bestShort = pickCandidate(shorts, anchor, true, spot);
  const bestLong = pickCandidate(longs, anchor, false, spot);
  return {
    rich: bestShort ? ticketFrom("rich", bestShort, spot) : null,
    cheap: bestLong ? ticketFrom("cheap", bestLong, spot) : null,
  };
}

function ticketFrom(side: TradeSide, candidate: Candidate, spot: number): ListedTicket | null {
  const gapFraction = simpleGapFraction(candidate.forward, spot);
  if (gapFraction == null) return null;
  return {
    side,
    strike: candidate.strike,
    forward: candidate.forward,
    gapFraction,
    lockedFraction: side === "rich" ? gapFraction : -gapFraction,
    quotedCoins: candidate.coins,
  };
}

export function tradableCoins(notional: number | null, spot: number | null, quotedCoins: number | null): number | null {
  if (notional == null || spot == null || quotedCoins == null) return null;
  if (!(notional > 0) || !(spot > 0) || !(quotedCoins > 0)) return null;
  return Math.min(notional / spot, quotedCoins);
}

export function expiryDollars(
  index: number | null,
  quotedCoins: number | null,
  executablePercent: number | null,
  notional: number | null,
): number | null {
  const coins = tradableCoins(notional, index, quotedCoins);
  if (coins == null || index == null || executablePercent == null || !Number.isFinite(executablePercent)) return null;
  return executablePercent * coins * index;
}

export function summarizeBook(rows: SizedStrike[], spot: number | null, yearFraction: number | null): BookSummary {
  const mid = buildSide(toStrikeQuotes(rows), "mid", spot, yearFraction);
  const direction = directionFromMid(mid.crossForward ?? mid.formulaForward, spot);
  const anchor = mid.crossForward ?? mid.formulaForward;
  const tickets = listTickets(rows, spot, anchor);
  const ticket = direction === "rich" ? tickets.rich : direction === "cheap" ? tickets.cheap : null;
  return {
    side: direction === "rich" || direction === "cheap" ? direction : null,
    strike: ticket?.strike ?? null,
    executablePercent: ticket?.lockedFraction ?? null,
    quotedCoins: ticket?.quotedCoins ?? null,
    days: tenorDays(yearFraction),
  };
}

function fundingUsed(venue: VenueInput): { funding: number | null; source: FundingSource | null } {
  if (venue.average != null && Number.isFinite(venue.average)) return { funding: venue.average, source: "average" };
  if (venue.latest != null && Number.isFinite(venue.latest)) return { funding: venue.latest, source: "latest" };
  return { funding: null, source: null };
}

function advantageOf(
  side: TradeSide | null,
  shortCarry: number | null,
  longCarry: number | null,
  funding: number | null,
  yearFraction: number | null,
  notional: number | null,
): number | null {
  if (side == null || funding == null || yearFraction == null || notional == null) return null;
  if (!(yearFraction > 0) || !(notional > 0) || !Number.isFinite(funding)) return null;
  if (side === "rich") {
    if (shortCarry == null || !Number.isFinite(shortCarry)) return null;
    return (shortCarry - funding) * yearFraction * notional;
  }
  if (longCarry == null || !Number.isFinite(longCarry)) return null;
  return (funding - longCarry) * yearFraction * notional;
}

export function scoreVenues(
  venues: VenueInput[],
  side: TradeSide | null,
  shortCarry: number | null,
  longCarry: number | null,
  yearFraction: number | null,
  notional: number | null,
): { scores: VenueScore[]; winner: VenueId | null } {
  const order: VenueId[] = ["hyperliquid", "velocity"];
  const ranked = order.flatMap((id) => {
    const venue = venues.find((item) => item.id === id);
    if (!venue) return [];
    const used = fundingUsed(venue);
    return [
      {
        id,
        fundingUsed: used.funding,
        source: used.source,
        advantage: advantageOf(side, shortCarry, longCarry, used.funding, yearFraction, notional),
      },
    ];
  });
  let winner: VenueId | null = null;
  for (const score of ranked) {
    if (score.fundingUsed == null) continue;
    if (winner == null) {
      winner = score.id;
      continue;
    }
    const current = ranked.find((item) => item.id === winner);
    if (!current) {
      winner = score.id;
      continue;
    }
    const nextEdge = score.advantage;
    const currentEdge = current.advantage;
    if (nextEdge != null && currentEdge != null && nextEdge > currentEdge) winner = score.id;
    else if (nextEdge != null && currentEdge == null) winner = score.id;
  }
  return {
    winner,
    scores: ranked.map((score) => ({ ...score, recommended: score.id === winner })),
  };
}

export function alignedFundingDollars(
  side: TradeSide,
  fundingAnnualized: number | null,
  yearFraction: number | null,
  notional: number | null,
): number | null {
  if (fundingAnnualized == null || yearFraction == null || notional == null) return null;
  if (!Number.isFinite(fundingAnnualized) || !(yearFraction > 0) || !(notional > 0)) return null;
  const received = fundingAnnualized * yearFraction * notional;
  return side === "rich" ? received : -received;
}

function projection(
  key: Projection["key"],
  side: TradeSide | null,
  fundingAnnualized: number | null,
  lockedDollars: number | null,
  yearFraction: number | null,
  notional: number | null,
): Projection {
  const fundingDollars =
    side == null ? null : alignedFundingDollars(side, fundingAnnualized, yearFraction, notional);
  const advantageDollars =
    lockedDollars == null || fundingDollars == null ? null : lockedDollars - fundingDollars;
  return { key, fundingAnnualized, fundingDollars, advantageDollars };
}

export function buildRead(input: ReadInput): ReadResult {
  const notionalValid = Number.isFinite(input.notional) && input.notional > 0;
  const notional = notionalValid ? input.notional : null;
  const days = tenorDays(input.yearFraction);
  const direction = directionFromMid(input.midForward, input.spot);
  const tickets = listTickets(input.rows, input.spot, input.midForward);
  const ticket = direction === "rich" ? tickets.rich : direction === "cheap" ? tickets.cheap : null;
  const shortCarry = simpleCarry(tickets.rich?.gapFraction ?? null, input.yearFraction);
  const longCarry = simpleCarry(tickets.cheap?.gapFraction ?? null, input.yearFraction);
  const side: TradeSide | null = direction === "rich" || direction === "cheap" ? direction : null;
  const coinsWanted =
    notional != null && input.spot != null && input.spot > 0 ? notional / input.spot : null;
  const coinsTradable = tradableCoins(notional, input.spot, ticket?.quotedCoins ?? null);
  const traded = coinsTradable != null && input.spot != null ? coinsTradable * input.spot : null;
  const lockedFraction = ticket?.lockedFraction ?? null;
  const lockedDollars = simpleDollars(lockedFraction, traded);
  const { scores, winner } = scoreVenues(
    input.venues,
    side,
    shortCarry,
    longCarry,
    input.yearFraction,
    traded,
  );
  const chosen = scores.find((score) => score.id === winner) ?? null;
  const comparisonFunding = chosen?.fundingUsed ?? null;
  const executableCarry = direction === "rich" ? shortCarry : direction === "cheap" ? longCarry : null;
  let stance: Stance = "unknown";
  if (!notionalValid) stance = "unknown";
  else if (direction === "flat") stance = "flat";
  else if (direction === "unknown") stance = "unknown";
  else if (input.yearFraction == null || comparisonFunding == null || ticket == null || executableCarry == null) stance = "unknown";
  else if (direction === "rich") stance = executableCarry > comparisonFunding ? "options-rich" : "spread-eats";
  else stance = executableCarry < comparisonFunding ? "options-cheap" : "spread-eats";

  const yearlyCarry = executableCarry;
  const breakevenAnnualized = ticket != null ? executableCarry : null;
  const projections: Projection[] =
    side == null
      ? []
      : [
          projection("latest", side, chosen == null ? null : venueField(input.venues, chosen.id, "latest"), lockedDollars, input.yearFraction, traded),
          projection("average", side, chosen == null ? null : venueField(input.venues, chosen.id, "average"), lockedDollars, input.yearFraction, traded),
          projection("zero", side, 0, lockedDollars, input.yearFraction, traded),
        ];

  return {
    notionalValid,
    tenorDays: days,
    shortTenor: isShortTenor(input.yearFraction),
    direction,
    stance,
    ticket,
    coinsWanted,
    coinsTradable,
    bookCapsSize: coinsWanted != null && coinsTradable != null && coinsTradable + 1e-9 < coinsWanted,
    tradableNotional: traded,
    midGapFraction: simpleGapFraction(input.midForward, input.spot),
    midDollarsOnNotional: simpleDollars(simpleGapFraction(input.midForward, input.spot), notional),
    lockedFraction,
    lockedDollars,
    yearlyCarry,
    breakevenAnnualized,
    breakevenSense: direction === "rich" ? "above" : direction === "cheap" ? "below" : null,
    venueId: winner,
    comparisonFunding,
    comparisonSource: chosen?.source ?? null,
    venues: scores,
    projections,
    recommendSpot: stance === "options-rich" ? "buy" : stance === "options-cheap" ? "sell" : null,
  };
}

function venueField(venues: VenueInput[], id: VenueId, field: "latest" | "average"): number | null {
  const venue = venues.find((item) => item.id === id);
  if (!venue) return null;
  const value = venue[field];
  return value != null && Number.isFinite(value) ? value : null;
}

export function summarizeRates(samples: RateSample[], nowMs: number): RateSummary {
  const windowStart = nowMs - DAY_MS;
  const inWindow = samples
    .filter((sample) => Number.isFinite(sample.timeMs) && Number.isFinite(sample.annualized) && sample.timeMs >= windowStart && sample.timeMs <= nowMs)
    .sort((a, b) => a.timeMs - b.timeMs);
  if (inWindow.length === 0) {
    return { latest: null, averageAnnualized: null, latestPercentile: null, series: [] };
  }
  const latest = inWindow[inWindow.length - 1];
  const averageAnnualized = inWindow.reduce((sum, sample) => sum + sample.annualized, 0) / inWindow.length;
  const latestPercentile = inWindow.filter((sample) => sample.annualized <= latest.annualized).length / inWindow.length;
  const byHour = new Map<number, RateSample>();
  for (const sample of inWindow) byHour.set(Math.floor(sample.timeMs / HOUR_MS), sample);
  const series = [...byHour.values()].sort((a, b) => a.timeMs - b.timeMs).slice(-24);
  return { latest, averageAnnualized, latestPercentile, series };
}

export function spotFillVersusIndex(input: {
  side: "buy" | "sell";
  inAmount: number | null;
  outAmount: number | null;
  index: number | null;
  lockedDollars: number | null;
}): SpotFill {
  const usdc = input.side === "buy" ? input.inAmount : input.outAmount;
  const coins = input.side === "buy" ? input.outAmount : input.inAmount;
  if (usdc == null || coins == null || !(usdc > 0) || !(coins > 0) || !Number.isFinite(usdc) || !Number.isFinite(coins)) {
    return { price: null, coins: null, priceDelta: null, adverseDollars: null, usesUpLock: false };
  }
  const price = usdc / coins;
  if (input.index == null || !(input.index > 0) || !Number.isFinite(input.index)) {
    return { price, coins, priceDelta: null, adverseDollars: null, usesUpLock: false };
  }
  const priceDelta = price - input.index;
  const adversePerCoin = input.side === "buy" ? priceDelta : -priceDelta;
  const adverseDollars = Math.max(0, adversePerCoin) * coins;
  const usesUpLock =
    input.lockedDollars != null && input.lockedDollars > 0 && adverseDollars > input.lockedDollars;
  return { price, coins, priceDelta, adverseDollars, usesUpLock };
}

/** Jupiter `priceImpactPct` is a fraction of price. 0.01 means 1%. */
export function jupiterImpactFraction(raw: string | null | undefined): number | null {
  if (raw == null || raw.trim() === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return value;
}
