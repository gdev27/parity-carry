import { COINGECKO_COIN_IDS, COINGECKO_INDEX_IDS, type Asset } from "../assets";
import { blankHyperliquid, blankVelocity } from "../blanks";
import { asNumber, rawText } from "../parse";
import { annualizeHourlyFraction, reportedFunding, velocityHourlyFraction } from "../parity";
import { summarizeRates, type RateSample } from "../read";
import type { CoingeckoRow, CoingeckoView, FundingPayload, HyperliquidView, SpotView, VelocityView } from "../types";

const HL_URL = "https://api.hyperliquid.xyz/info";
const VELOCITY_URL = "https://data.velocity.exchange/market";

const HL_FORMULA = "Hyperliquid fundingRate is an hourly fraction. Annualized = fundingRate × 24 × 365.";
const VELOCITY_FORMULA =
  "hourly fraction = Number(fundingRate) / Number(oraclePriceTwap). Annualized = hourly fraction × 24 × 365. fundingRate is the exchange record, not a fraction.";
const CG_FORMULA = "CoinGecko funding_rate as reported. Not annualized.";

function coinGeckoConfig() {
  const plan = (process.env.COINGECKO_API_PLAN || "demo").toLowerCase();
  if (plan === "pro") {
    return {
      base: "https://pro-api.coingecko.com/api/v3",
      header: "x-cg-pro-api-key",
    };
  }
  return {
    base: "https://api.coingecko.com/api/v3",
    header: "x-cg-demo-api-key",
  };
}

async function readJson(response: Response, label: string): Promise<unknown> {
  if (!response.ok) throw new Error(`${label} HTTP ${response.status}`);
  return response.json();
}

async function loadHyperliquid(asset: Asset, now: number): Promise<HyperliquidView> {
  const windowStartMs = now - 24 * 60 * 60 * 1000;
  const source = `POST ${HL_URL} {"type":"fundingHistory","coin":"${asset}"}`;
  try {
    const response = await fetch(HL_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ type: "fundingHistory", coin: asset, startTime: windowStartMs }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const payload = await readJson(response, "Hyperliquid");
    if (!Array.isArray(payload)) throw new Error("Hyperliquid fundingHistory was not an array");
    const prints = payload.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const hourly = asNumber("fundingRate" in entry ? entry.fundingRate : null);
      const timeMs = asNumber("time" in entry ? entry.time : null);
      if (hourly == null || timeMs == null) return [];
      const premium = "premium" in entry ? rawText(entry.premium) : null;
      return [{ hourly, timeMs, premium }];
    });
    prints.sort((a, b) => a.timeMs - b.timeMs);
    const latest = prints.at(-1);
    if (!latest) return blankHyperliquid("Hyperliquid returned no funding prints in the last 24 hours", source, windowStartMs);
    const rates: RateSample[] = prints.flatMap((print) => {
      const annualized = annualizeHourlyFraction(print.hourly);
      if (annualized == null) return [];
      return [{ timeMs: print.timeMs, annualized }];
    });
    const summary = summarizeRates(rates, now);
    return {
      ok: true,
      source,
      timeMs: latest.timeMs,
      fundingRateHourly: latest.hourly,
      annualized: annualizeHourlyFraction(latest.hourly),
      averageAnnualized: summary.averageAnnualized,
      latestPercentile: summary.latestPercentile,
      series: summary.series,
      premiumAsReported: latest.premium,
      samples: prints.length,
      windowStartMs,
      formula: HL_FORMULA,
    };
  } catch (error) {
    return blankHyperliquid(error instanceof Error ? error.message : "Hyperliquid request failed", source, windowStartMs);
  }
}

async function loadVelocity(asset: Asset): Promise<VelocityView> {
  const source = `GET ${VELOCITY_URL}/${asset}-PERP/fundingRates`;
  try {
    const response = await fetch(`${VELOCITY_URL}/${asset}-PERP/fundingRates`, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const payload = await readJson(response, "Velocity");
    const records =
      payload && typeof payload === "object" && "records" in payload && Array.isArray(payload.records)
        ? payload.records
        : null;
    if (!records) throw new Error("Velocity payload missing records");
    const parsed: Array<{
      timeMs: number;
      fundingRate: string;
      oraclePriceTwap: string;
      symbol: string | null;
      annualized: number | null;
    }> = [];
    for (const record of records) {
      if (!record || typeof record !== "object") continue;
      const timeSec = asNumber("ts" in record ? record.ts : null);
      const fundingRate = "fundingRate" in record ? rawText(record.fundingRate) : null;
      const oraclePriceTwap = "oraclePriceTwap" in record ? rawText(record.oraclePriceTwap) : null;
      if (timeSec == null || fundingRate == null || oraclePriceTwap == null) continue;
      const timeMs = timeSec > 1e12 ? timeSec : timeSec * 1000;
      const symbol = "symbol" in record && typeof record.symbol === "string" ? record.symbol : null;
      const funding = asNumber(fundingRate);
      const oracle = asNumber(oraclePriceTwap);
      const hourly = funding == null || oracle == null ? null : velocityHourlyFraction(funding, oracle);
      parsed.push({
        timeMs,
        fundingRate,
        oraclePriceTwap,
        symbol,
        annualized: hourly == null ? null : annualizeHourlyFraction(hourly),
      });
    }
    const latest = parsed.reduce<(typeof parsed)[number] | null>((best, item) => {
      if (!best || item.timeMs > best.timeMs) return item;
      return best;
    }, null);
    if (!latest) return blankVelocity("Velocity returned no funding records", source);
    const summary = summarizeRates(
      parsed.flatMap((item) => (item.annualized == null ? [] : [{ timeMs: item.timeMs, annualized: item.annualized }])),
      Date.now(),
    );
    const inWindow = summary.latest != null && summary.latest.timeMs === latest.timeMs;
    return {
      ok: true,
      source,
      timeMs: latest.timeMs,
      symbol: latest.symbol,
      fundingRate: latest.fundingRate,
      oraclePriceTwap: latest.oraclePriceTwap,
      hourlyFraction: (() => {
        const funding = asNumber(latest.fundingRate);
        const oracle = asNumber(latest.oraclePriceTwap);
        return funding == null || oracle == null ? null : velocityHourlyFraction(funding, oracle);
      })(),
      annualized: latest.annualized,
      averageAnnualized: summary.averageAnnualized,
      latestPercentile: inWindow ? summary.latestPercentile : null,
      series: summary.series,
      formula: VELOCITY_FORMULA,
    };
  } catch (error) {
    return blankVelocity(error instanceof Error ? error.message : "Velocity request failed", source);
  }
}

function coingeckoRows(payload: unknown, asset: Asset): CoingeckoRow[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && "data" in payload && Array.isArray(payload.data)
      ? payload.data
      : null;
  if (!list) throw new Error("CoinGecko derivatives payload was not a list");
  const accepted = new Set(COINGECKO_INDEX_IDS[asset]);
  const rows: CoingeckoRow[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const contract = "contract_type" in entry && typeof entry.contract_type === "string" ? entry.contract_type : "";
    if (contract.toLowerCase() !== "perpetual") continue;
    const indexId = "index_id" in entry && typeof entry.index_id === "string" ? entry.index_id.toUpperCase() : "";
    const coinId = "coin_id" in entry && typeof entry.coin_id === "string" ? entry.coin_id.toLowerCase() : "";
    const coinOk = coinId === { SOL: "solana", ETH: "ethereum", BTC: "bitcoin" }[asset];
    if (!accepted.has(indexId) && !coinOk) continue;
    const funding = asNumber("funding_rate" in entry ? entry.funding_rate : null);
    rows.push({
      market: "market" in entry && typeof entry.market === "string" ? entry.market : "unknown market",
      symbol: "symbol" in entry && typeof entry.symbol === "string" ? entry.symbol : "",
      contractType: contract,
      fundingRateAsReported: funding == null ? null : reportedFunding(funding),
      index: asNumber("index" in entry ? entry.index : null),
      price: "price" in entry ? rawText(entry.price) : null,
      openInterest: asNumber("open_interest" in entry ? entry.open_interest : null),
      volume24h: asNumber("volume_24h" in entry ? entry.volume_24h : null),
      spread: asNumber("spread" in entry ? entry.spread : null),
      oiPercentileCrossSection: null,
    });
  }
  const oiValues = rows
    .map((row) => row.openInterest)
    .filter((value): value is number => value != null && Number.isFinite(value))
    .sort((a, b) => a - b);
  for (const row of rows) {
    if (row.openInterest == null || oiValues.length === 0) {
      row.oiPercentileCrossSection = null;
      continue;
    }
    const rank = oiValues.filter((value) => value <= row.openInterest!).length;
    row.oiPercentileCrossSection = rank / oiValues.length;
  }
  rows.sort((a, b) => a.market.localeCompare(b.market) || a.symbol.localeCompare(b.symbol));
  return rows;
}

async function loadCoingecko(asset: Asset): Promise<CoingeckoView> {
  const { base, header } = coinGeckoConfig();
  const url = `${base}/derivatives`;
  const source = `GET ${url}`;
  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    return {
      ok: false,
      error: "COINGECKO_API_KEY is not set on the server",
      source,
      rows: [],
      formula: CG_FORMULA,
    };
  }
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", [header]: key },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: "CoinGecko rejected the API key", source, rows: [], formula: CG_FORMULA };
    }
    const payload = await readJson(response, "CoinGecko");
    return { ok: true, source, rows: coingeckoRows(payload, asset), formula: CG_FORMULA };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "CoinGecko request failed",
      source,
      rows: [],
      formula: CG_FORMULA,
    };
  }
}

async function loadSpot(asset: Asset): Promise<SpotView> {
  const id = COINGECKO_COIN_IDS[asset];
  const { base, header } = coinGeckoConfig();
  const source = `GET ${base}/simple/price?ids=${id}&vs_currencies=usd`;
  const key = process.env.COINGECKO_API_KEY;
  if (!key) return { ok: false, usd: null, error: "COINGECKO_API_KEY is not set on the server", source };
  try {
    const response = await fetch(`${base}/simple/price?ids=${id}&vs_currencies=usd`, {
      headers: { accept: "application/json", [header]: key },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 401 || response.status === 403) {
      return { ok: false, usd: null, error: "CoinGecko rejected the API key", source };
    }
    const payload = await readJson(response, "CoinGecko spot");
    const coin = payload && typeof payload === "object" ? (payload as Record<string, unknown>)[id] : null;
    const usd = coin && typeof coin === "object" && "usd" in coin && typeof coin.usd === "number" ? coin.usd : null;
    if (usd == null || !(usd > 0)) return { ok: false, usd: null, error: "CoinGecko spot was missing", source };
    return { ok: true, usd, source };
  } catch (error) {
    return {
      ok: false,
      usd: null,
      error: error instanceof Error ? error.message : "CoinGecko spot request failed",
      source,
    };
  }
}

export async function loadFunding(asset: Asset): Promise<FundingPayload> {
  const now = Date.now();
  const [hyperliquid, velocity, coingecko, spot] = await Promise.all([
    loadHyperliquid(asset, now),
    loadVelocity(asset),
    loadCoingecko(asset),
    loadSpot(asset),
  ]);
  return {
    ok: true,
    asset,
    fetchedAt: new Date(now).toISOString(),
    hyperliquid,
    velocity,
    coingecko,
    spot,
  };
}
