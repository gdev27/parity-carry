import { annualizeHourlyFraction } from "./parity";

export type FundingSeries = {
  venue: string;
  hourlyFractions: number[];
  sampleSize: number;
  realizedSum: number;
  latestHourly: number | null;
  latestAnnualized: number | null;
  hourlyStdev: number | null;
  note: string;
};

export function sumHourly(values: number[]): number {
  return values.reduce((acc, value) => acc + value, 0);
}

export function stdev(values: number[]): number | null {
  if (values.length < 2) return null;
  const mean = sumHourly(values) / values.length;
  const variance = values.reduce((acc, value) => acc + (value - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function annualizeHourly(hourly: number): number | null {
  return annualizeHourlyFraction(hourly);
}

export async function hyperliquidFunding(coin: string, startMs: number): Promise<FundingSeries> {
  const res = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "fundingHistory", coin, startTime: startMs }),
  });
  if (!res.ok) throw new Error(`Hyperliquid ${res.status}`);
  const rows = (await res.json()) as Array<{ fundingRate: string; time: number }>;
  const hourly = rows.map((r) => Number(r.fundingRate)).filter((x) => Number.isFinite(x));
  const latest = hourly.length ? hourly[hourly.length - 1] : null;
  return {
    venue: "Hyperliquid",
    hourlyFractions: hourly,
    sampleSize: hourly.length,
    realizedSum: sumHourly(hourly),
    latestHourly: latest,
    latestAnnualized: latest == null ? null : annualizeHourly(latest),
    hourlyStdev: stdev(hourly),
    note: "fundingRate treated as hourly fraction of notional; annualized = hourly × 24 × 365",
  };
}

/**
 * Velocity (Drift data API successor).
 * Live fields: fundingRate + oraclePriceTwap as decimals.
 * hourlyFraction = fundingRate / oraclePriceTwap
 */
export async function velocityFunding(symbol: string, lookbackHours: number): Promise<FundingSeries> {
  const res = await fetch(`https://data.velocity.exchange/market/${symbol}/fundingRates`);
  if (!res.ok) throw new Error(`Velocity ${res.status}`);
  const json = (await res.json()) as {
    records?: Array<{ fundingRate: string; oraclePriceTwap: string; ts: number }>;
  };
  const now = Date.now() / 1000;
  const cutoff = now - lookbackHours * 3600;
  const hourly: number[] = [];
  for (const r of json.records ?? []) {
    if (r.ts < cutoff) continue;
    const fr = Number(r.fundingRate);
    const px = Number(r.oraclePriceTwap);
    if (!(px > 0) || !Number.isFinite(fr)) continue;
    hourly.push(fr / px);
  }
  hourly.reverse();
  const latest = hourly.length ? hourly[hourly.length - 1] : null;
  return {
    venue: "Drift (via Velocity Data API)",
    hourlyFractions: hourly,
    sampleSize: hourly.length,
    realizedSum: sumHourly(hourly),
    latestHourly: latest,
    latestAnnualized: latest == null ? null : annualizeHourly(latest),
    hourlyStdev: stdev(hourly),
    note: "hourlyFraction = fundingRate / oraclePriceTwap from Velocity records; annualized = hourly × 24 × 365",
  };
}
