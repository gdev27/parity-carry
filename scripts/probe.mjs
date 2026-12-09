import { existsSync, readFileSync } from "node:fs";

if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match || process.env[match[1]] != null) continue;
    process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
}

const post = async (url, body) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const json = await response.json().catch(() => null);
  return { status: response.status, json };
};

const get = async (url, headers) => {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  const json = await response.json().catch(() => null);
  return { status: response.status, json };
};

let failed = false;
function report(name, ok, detail) {
  console.log(`${ok ? "ok" : "FAIL"}  ${name}  ${detail}`);
  if (!ok) failed = true;
}

const instruments = await post("https://api.derive.xyz/v3/public/get_all_instruments", {
  instrument_type: "option",
  currency: "SOL",
  expired: false,
  page: 1,
  page_size: 1000,
});
const listed = instruments.json?.result?.instruments ?? [];
const expiries = [...new Set(listed.map((item) => String(item.instrument_name ?? "").split("-")[1]))].sort();
report(
  "Derive instruments",
  instruments.status === 200 && listed.length > 0,
  `HTTP ${instruments.status}, ${listed.length} SOL options, expiries ${expiries.join(", ") || "none"}`,
);

const nearest = listed
  .map((item) => ({
    date: String(item.instrument_name ?? "").split("-")[1],
    expiry: Number(item.option_details?.expiry),
  }))
  .filter((item) => Number.isFinite(item.expiry) && item.expiry * 1000 > Date.now() + 3_600_000)
  .sort((a, b) => a.expiry - b.expiry)[0];

if (nearest) {
  const tickers = await post("https://api.derive.xyz/v3/public/get_tickers", {
    instrument_type: "option",
    currency: "SOL",
    expiry_date: Number(nearest.date),
  });
  const book = tickers.json?.result?.tickers ?? {};
  const sample = Object.values(book)[0];
  const keys = sample ? Object.keys(sample).sort().join(",") : "none";
  report(
    "Derive tickers",
    tickers.status === 200 && Object.keys(book).length > 0 && sample?.a != null && sample?.I != null,
    `HTTP ${tickers.status}, expiry ${nearest.date}, ${Object.keys(book).length} names, keys ${keys}`,
  );
} else {
  report("Derive tickers", false, "no SOL expiry at least 1 hour out");
}

const hl = await post("https://api.hyperliquid.xyz/info", {
  type: "fundingHistory",
  coin: "SOL",
  startTime: Date.now() - 24 * 60 * 60 * 1000,
});
const prints = Array.isArray(hl.json) ? hl.json : [];
const latest = prints[prints.length - 1];
report(
  "Hyperliquid",
  hl.status === 200 && latest?.fundingRate != null,
  `HTTP ${hl.status}, ${prints.length} hourly prints, latest fundingRate ${latest?.fundingRate ?? "missing"} (hourly fraction, annualize × 24 × 365)`,
);

const velocity = await get("https://data.velocity.exchange/market/SOL-PERP/fundingRates");
const records = velocity.json?.records ?? [];
const record = records[0];
const hourly =
  record && Number(record.oraclePriceTwap) > 0 ? Number(record.fundingRate) / Number(record.oraclePriceTwap) : null;
report(
  "Velocity",
  velocity.status === 200 && record?.fundingRate != null && record?.oraclePriceTwap != null,
  `HTTP ${velocity.status}, ${records.length} records, fundingRate ${record?.fundingRate ?? "missing"}, oraclePriceTwap ${record?.oraclePriceTwap ?? "missing"}, hourly fraction ${hourly ?? "missing"}`,
);

const jupiter = await get(
  "https://api.jup.ag/swap/v2/order?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=10000000",
);
report(
  "Jupiter order",
  jupiter.status === 200 && jupiter.json?.inAmount && jupiter.json?.outAmount,
  `HTTP ${jupiter.status}, in ${jupiter.json?.inAmount ?? "missing"} out ${jupiter.json?.outAmount ?? "missing"} router ${jupiter.json?.router ?? "n/a"}`,
);

if (process.env.COINGECKO_API_KEY) {
  const plan = (process.env.COINGECKO_API_PLAN || "demo").toLowerCase();
  const cgBase =
    plan === "pro" ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
  const cgHeader = plan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key";
  const cg = await get(`${cgBase}/derivatives`, {
    accept: "application/json",
    [cgHeader]: process.env.COINGECKO_API_KEY,
  });
  const rows = Array.isArray(cg.json) ? cg.json : [];
  const solPerps = rows.filter(
    (row) => String(row.contract_type ?? "").toLowerCase() === "perpetual" && String(row.index_id ?? "").toUpperCase() === "SOL",
  );
  report(
    "CoinGecko derivatives",
    cg.status === 200,
    `HTTP ${cg.status}, ${rows.length} rows, ${solPerps.length} SOL perpetuals, funding_rate left as reported`,
  );
} else {
  console.log("skip CoinGecko derivatives  COINGECKO_API_KEY is not set");
}

if (failed) process.exit(1);
console.log("probe finished");
