export type SideQuotes = {
  strike: number;
  callBid: number | null;
  callAsk: number | null;
  putBid: number | null;
  putAsk: number | null;
};

export type ForwardMode = "mid" | "longExecutable" | "shortExecutable";

export function syntheticForwardAtStrike(q: SideQuotes, mode: ForwardMode): number | null {
  const call =
    mode === "mid"
      ? mid(q.callBid, q.callAsk)
      : mode === "longExecutable"
        ? q.callAsk
        : q.callBid;
  const put =
    mode === "mid"
      ? mid(q.putBid, q.putAsk)
      : mode === "longExecutable"
        ? q.putBid
        : q.putAsk;
  if (call == null || put == null) return null;
  // Spec form F = K + (C - P) under zero-discount assumption
  return q.strike + (call - put);
}

function mid(bid: number | null, ask: number | null): number | null {
  if (bid != null && ask != null) return (bid + ask) / 2;
  return bid ?? ask;
}

/** Premium for synthetic long forward = long call + short put */
export function longForwardPremium(q: SideQuotes): number | null {
  if (q.callAsk == null || q.putBid == null) return null;
  return q.callAsk - q.putBid;
}

export function shortForwardPremium(q: SideQuotes): number | null {
  if (q.callBid == null || q.putAsk == null) return null;
  return q.callBid - q.putAsk;
}

/**
 * Discount-invariant proxy: strike where call premium ≈ put premium (C-P≈0).
 * Interpolate between neighboring strikes when signs flip.
 */
export function crossedForwardStrike(
  quotes: SideQuotes[],
  mode: ForwardMode,
): { strike: number; premiumDiff: number } | null {
  const sorted = [...quotes].sort((a, b) => a.strike - b.strike);
  const diffs: { strike: number; diff: number }[] = [];
  for (const q of sorted) {
    let c: number | null;
    let p: number | null;
    if (mode === "mid") {
      c = mid(q.callBid, q.callAsk);
      p = mid(q.putBid, q.putAsk);
    } else if (mode === "longExecutable") {
      c = q.callAsk;
      p = q.putBid;
    } else {
      c = q.callBid;
      p = q.putAsk;
    }
    if (c == null || p == null) continue;
    diffs.push({ strike: q.strike, diff: c - p });
  }
  if (diffs.length === 0) return null;
  for (let i = 0; i < diffs.length - 1; i++) {
    const a = diffs[i];
    const b = diffs[i + 1];
    if (a.diff === 0) return { strike: a.strike, premiumDiff: 0 };
    if (a.diff * b.diff <= 0) {
      const w = Math.abs(a.diff) / (Math.abs(a.diff) + Math.abs(b.diff) || 1);
      const strike = a.strike + w * (b.strike - a.strike);
      return { strike, premiumDiff: 0 };
    }
  }
  // nearest to zero
  let best = diffs[0];
  for (const d of diffs) {
    if (Math.abs(d.diff) < Math.abs(best.diff)) best = d;
  }
  return { strike: best.strike, premiumDiff: best.diff };
}

export function yearsToExpiry(expiryUnix: number, nowSec = Date.now() / 1000): number {
  return (expiryUnix - nowSec) / (365.25 * 86400);
}

export function impliedRateLog(F: number, S: number, T: number): number | null {
  if (!(F > 0) || !(S > 0) || !(T > 0)) return null;
  return Math.log(F / S) / T;
}

export function impliedRateSimple(F: number, S: number, T: number): number | null {
  if (!(S > 0) || !(T > 0)) return null;
  return (F - S) / (S * T);
}

export function stdev(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const v = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(v);
}

export function annualizeHourly(hourlyFraction: number): number {
  return hourlyFraction * 24 * 365;
}

export function sumHourly(rates: number[]): number {
  return rates.reduce((a, b) => a + b, 0);
}

export function crossSectionalPercentile(value: number, population: number[]): number | null {
  const xs = population.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!xs.length || !Number.isFinite(value)) return null;
  let below = 0;
  for (const x of xs) if (x <= value) below += 1;
  return (below / xs.length) * 100;
}
