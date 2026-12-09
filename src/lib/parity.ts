export const MS_PER_HOUR = 60 * 60 * 1000;
export const ACT_365_25_MS = 365.25 * 24 * MS_PER_HOUR;
/** Hyperliquid and Velocity hourly fractions annualize with a 365-day year, not 365.25. */
export const HOURLY_PERIODS_PER_YEAR = 24 * 365;

export type QuoteSide = "long" | "short" | "mid";

export interface QuoteLeg {
  bid: number | null;
  ask: number | null;
}

export interface StrikeQuote {
  strike: number;
  call: QuoteLeg;
  put: QuoteLeg;
}

export interface Cross {
  forward: number;
  lowerStrike: number;
  upperStrike: number;
  lowerSynthetic: number;
  upperSynthetic: number;
}

export interface NearestForward {
  strike: number;
  synthetic: number;
  forward: number;
  rule: string;
}

export interface RatePair {
  continuous: number | null;
  simple: number | null;
}

export interface ForwardSide {
  side: QuoteSide;
  syntheticLabel: string;
  crossForward: number | null;
  crossLowerStrike: number | null;
  crossUpperStrike: number | null;
  crossLowerSynthetic: number | null;
  crossUpperSynthetic: number | null;
  nearestStrike: number | null;
  nearestSynthetic: number | null;
  formulaForward: number | null;
  nearestRule: string | null;
  crossRates: RatePair;
  formulaRates: RatePair;
}

export interface ExpiryCandidate {
  date: string;
  expiryMs: number;
}

const SIDE_LABEL: Record<QuoteSide, string> = {
  long: "call ask − put bid",
  short: "call bid − put ask",
  mid: "call mid − put mid",
};

export function usableQuote(price: unknown, size: unknown): number | null {
  const px = typeof price === "number" ? price : typeof price === "string" ? Number(price) : Number.NaN;
  const sz = usableSize(size);
  if (!Number.isFinite(px) || sz == null) return null;
  if (px <= 0) return null;
  return px;
}

/** Positive size only. A missing or zero size is not a quoted amount. */
export function usableSize(size: unknown): number | null {
  const sz = typeof size === "number" ? size : typeof size === "string" ? Number(size) : Number.NaN;
  if (!Number.isFinite(sz) || sz <= 0) return null;
  return sz;
}

export function legMid(bid: number | null, ask: number | null): number | null {
  if (bid == null || ask == null) return null;
  if (!(bid > 0) || !(ask > 0)) return null;
  return (bid + ask) / 2;
}

/** Long buys the synthetic (pay the call, sell the put). Short sells it. Mid uses mids. */
export function synthetic(row: StrikeQuote, side: QuoteSide): number | null {
  if (side === "long") {
    if (row.call.ask == null || row.put.bid == null) return null;
    return row.call.ask - row.put.bid;
  }
  if (side === "short") {
    if (row.call.bid == null || row.put.ask == null) return null;
    return row.call.bid - row.put.ask;
  }
  const call = legMid(row.call.bid, row.call.ask);
  const put = legMid(row.put.bid, row.put.ask);
  if (call == null || put == null) return null;
  return call - put;
}

export function zeroCrossings(rows: StrikeQuote[], side: QuoteSide): Cross[] {
  const points = rows
    .map((row) => ({ strike: row.strike, synthetic: synthetic(row, side) }))
    .filter((point): point is { strike: number; synthetic: number } => point.synthetic != null && Number.isFinite(point.synthetic))
    .sort((a, b) => a.strike - b.strike);

  const crosses: Cross[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const left = points[index];
    const right = points[index + 1];
    if (left.strike === right.strike) continue;
    if (left.synthetic === 0 && right.synthetic === 0) continue;
    if (left.synthetic === 0) {
      if (index === 0) {
        crosses.push({
          forward: left.strike,
          lowerStrike: left.strike,
          upperStrike: left.strike,
          lowerSynthetic: 0,
          upperSynthetic: 0,
        });
      }
      continue;
    }
    if (left.synthetic * right.synthetic < 0 || right.synthetic === 0) {
      const span = right.synthetic - left.synthetic;
      if (span === 0) continue;
      const weight = (0 - left.synthetic) / span;
      if (weight < 0 || weight > 1) continue;
      crosses.push({
        forward: left.strike + weight * (right.strike - left.strike),
        lowerStrike: left.strike,
        upperStrike: right.strike,
        lowerSynthetic: left.synthetic,
        upperSynthetic: right.synthetic,
      });
    }
  }

  if (points.length === 1 && points[0].synthetic === 0) {
    crosses.push({
      forward: points[0].strike,
      lowerStrike: points[0].strike,
      upperStrike: points[0].strike,
      lowerSynthetic: 0,
      upperSynthetic: 0,
    });
  }
  return crosses;
}

export function pickCross(crosses: Cross[], spot: number | null): Cross | null {
  if (crosses.length === 0) return null;
  return [...crosses].sort((a, b) => {
    if (spot != null && Number.isFinite(spot)) {
      const distance = Math.abs(a.forward - spot) - Math.abs(b.forward - spot);
      if (distance !== 0) return distance;
    } else {
      const tightness =
        Math.abs(a.lowerSynthetic) + Math.abs(a.upperSynthetic) - (Math.abs(b.lowerSynthetic) + Math.abs(b.upperSynthetic));
      if (tightness !== 0) return tightness;
    }
    return a.forward - b.forward;
  })[0];
}

export function nearestForward(rows: StrikeQuote[], side: QuoteSide, spot: number | null): NearestForward | null {
  const usable = rows.flatMap((row) => {
    const value = synthetic(row, side);
    if (value == null || !Number.isFinite(value)) return [];
    return [{ strike: row.strike, synthetic: value, forward: row.strike + value }];
  });
  if (usable.length === 0) return null;
  const spotKnown = spot != null && Number.isFinite(spot);
  usable.sort((a, b) => {
    if (spotKnown) {
      const distance = Math.abs(a.strike - spot) - Math.abs(b.strike - spot);
      if (distance !== 0) return distance;
    } else {
      const distance = Math.abs(a.synthetic) - Math.abs(b.synthetic);
      if (distance !== 0) return distance;
    }
    return a.strike - b.strike;
  });
  const best = usable[0];
  return {
    ...best,
    rule: spotKnown ? "strike nearest the Derive index" : "strike whose synthetic is closest to zero (index missing)",
  };
}

export function yearFractionAct36525(expiryMs: number, nowMs: number): { yearFraction: number | null; reason: string | null } {
  if (!Number.isFinite(expiryMs) || !Number.isFinite(nowMs)) {
    return { yearFraction: null, reason: "expiry timestamp unavailable" };
  }
  const remaining = expiryMs - nowMs;
  if (remaining <= 0) return { yearFraction: null, reason: "expiry is not in the future" };
  if (remaining < MS_PER_HOUR) return { yearFraction: null, reason: "time to expiry is under 1 hour" };
  return { yearFraction: remaining / ACT_365_25_MS, reason: null };
}

export function ratesForForward(forward: number | null, spot: number | null, yearFraction: number | null): RatePair {
  if (forward == null || spot == null || yearFraction == null) return { continuous: null, simple: null };
  if (!(forward > 0) || !(spot > 0) || !(yearFraction > 0)) return { continuous: null, simple: null };
  return {
    continuous: Math.log(forward / spot) / yearFraction,
    simple: (forward - spot) / (spot * yearFraction),
  };
}

export function buildSide(rows: StrikeQuote[], side: QuoteSide, spot: number | null, yearFraction: number | null): ForwardSide {
  const cross = pickCross(zeroCrossings(rows, side), spot);
  const nearest = nearestForward(rows, side, spot);
  return {
    side,
    syntheticLabel: SIDE_LABEL[side],
    crossForward: cross?.forward ?? null,
    crossLowerStrike: cross?.lowerStrike ?? null,
    crossUpperStrike: cross?.upperStrike ?? null,
    crossLowerSynthetic: cross?.lowerSynthetic ?? null,
    crossUpperSynthetic: cross?.upperSynthetic ?? null,
    nearestStrike: nearest?.strike ?? null,
    nearestSynthetic: nearest?.synthetic ?? null,
    formulaForward: nearest?.forward ?? null,
    nearestRule: nearest?.rule ?? null,
    crossRates: ratesForForward(cross?.forward ?? null, spot, yearFraction),
    formulaRates: ratesForForward(nearest?.forward ?? null, spot, yearFraction),
  };
}

export function selectExpiry(candidates: ExpiryCandidate[], nowMs: number, requested: string | null): ExpiryCandidate | null {
  const ordered = [...candidates].sort((a, b) => a.expiryMs - b.expiryMs);
  if (requested) return ordered.find((candidate) => candidate.date === requested) ?? null;
  const tradable = ordered.filter((candidate) => candidate.expiryMs - nowMs >= MS_PER_HOUR);
  if (tradable.length > 0) return tradable[0];
  const future = ordered.filter((candidate) => candidate.expiryMs > nowMs);
  return future[0] ?? null;
}

export function median(values: number[]): number | null {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

export function indexFromPrints(values: number[]): { index: number | null; distinct: number } {
  const positive = values.filter((value) => Number.isFinite(value) && value > 0);
  return { index: median(positive), distinct: new Set(positive).size };
}

export function annualizeHourlyFraction(hourlyFraction: number): number | null {
  if (!Number.isFinite(hourlyFraction)) return null;
  return hourlyFraction * HOURLY_PERIODS_PER_YEAR;
}

/** Velocity `fundingRate` is a price increment. The hourly fraction divides it by `oraclePriceTwap`. */
export function velocityHourlyFraction(fundingRate: number, oraclePriceTwap: number): number | null {
  if (!Number.isFinite(fundingRate) || !Number.isFinite(oraclePriceTwap) || !(oraclePriceTwap > 0)) return null;
  return fundingRate / oraclePriceTwap;
}

/** CoinGecko `funding_rate` is shown as reported. This does not annualize. */
export function reportedFunding(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  return value;
}

export function carryMinusFunding(carry: number | null, fundingAnnualized: number | null): number | null {
  if (carry == null || fundingAnnualized == null) return null;
  if (!Number.isFinite(carry) || !Number.isFinite(fundingAnnualized)) return null;
  return carry - fundingAnnualized;
}

/** F > S means the forward is rich, so the spot hedge is a buy. F < S suggests selling spot. */
export function suggestSpotHedge(forward: number | null, spot: number | null): "buy" | "sell" | null {
  if (forward == null || spot == null || !Number.isFinite(forward) || !Number.isFinite(spot)) return null;
  if (forward > spot) return "buy";
  if (forward < spot) return "sell";
  return null;
}
