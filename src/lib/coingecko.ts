const BASE = "https://pro-api.coingecko.com/api/v3";
type CacheEntry = { expires: number; data: unknown };
const cache = new Map<string, CacheEntry>();

function key() {
  const k = process.env.COINGECKO_API_KEY;
  if (!k) throw new Error("COINGECKO_API_KEY is not set");
  return k;
}

export async function cgFetch<T>(
  path: string,
  opts?: { ttlMs?: number; searchParams?: Record<string, string | number | undefined> },
): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(opts?.searchParams ?? {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  const ttl = opts?.ttlMs ?? 15_000;
  const hit = cache.get(url.toString());
  if (hit && hit.expires > Date.now()) return hit.data as T;
  const res = await fetch(url, {
    headers: { accept: "application/json", "x-cg-pro-api-key": key() },
  });
  if (!res.ok) throw new Error(`CoinGecko ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as T;
  cache.set(url.toString(), { expires: Date.now() + ttl, data });
  return data;
}

export function simplePrice(ids: string[]) {
  return cgFetch<Record<string, { usd?: number }>>("/simple/price", {
    ttlMs: 15_000,
    searchParams: { ids: ids.join(","), vs_currencies: "usd" },
  });
}

export type DerivativeTicker = {
  market: string;
  symbol: string;
  coin_id: string | null;
  exchange_id: string;
  price: string;
  funding_rate: number;
  open_interest: number;
  volume_24h: number;
  spread: number;
  contract_type: string;
};

export function derivativesTickers(coinId: string) {
  return cgFetch<DerivativeTicker[]>("/derivatives", {
    ttlMs: 60_000,
    searchParams: { coin_ids: coinId, contract_type: "perpetual", per_page: 250 },
  });
}

export function walletBalances(address: string) {
  return cgFetch<{ data?: Array<{ attributes?: Record<string, string> }> }>(
    `/onchain/wallets/${address}/balances`,
    { ttlMs: 30_000, searchParams: { networks: "solana" } },
  );
}

export function tokenPools(mint: string) {
  return cgFetch<{ data?: Array<{ attributes?: { address?: string; reserve_in_usd?: string; name?: string } }> }>(
    `/onchain/networks/solana/tokens/${mint}/pools`,
    { ttlMs: 60_000 },
  );
}

export function poolOhlcv(pool: string, timeframe = "hour") {
  return cgFetch<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
    `/onchain/networks/solana/pools/${pool}/ohlcv/${timeframe}`,
    { ttlMs: 60_000, searchParams: { aggregate: 1, limit: 48, currency: "usd" } },
  );
}
