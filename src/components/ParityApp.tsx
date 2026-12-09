"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useCallback, useEffect, useState } from "react";

type ForwardSide = {
  side: string;
  syntheticLabel: string;
  crossForward: number | null;
  formulaForward: number | null;
  crossRates: { continuous: number | null; simple: number | null };
  formulaRates: { continuous: number | null; simple: number | null };
  nearestStrike: number | null;
  nearestSynthetic: number | null;
};

type ParityPayload = {
  ok: boolean;
  error?: string;
  asset: string;
  index: number | null;
  indexLabel: string;
  selectedExpiry: string | null;
  yearFraction: number | null;
  yearFractionReason: string | null;
  sides: { long: ForwardSide; short: ForwardSide; mid: ForwardSide };
  chain: Array<Record<string, unknown>>;
  expiries: Array<{ date: string; expiryMs: number; instrumentCount: number }>;
};

type FundingPayload = {
  ok?: boolean;
  error?: string;
  hyperliquid?: Record<string, unknown>;
  velocity?: Record<string, unknown>;
  coingecko?: {
    rows?: Array<Record<string, unknown>>;
    note?: string;
    formula?: string;
  };
};

function pct(x: number | null | undefined) {
  if (x == null || !Number.isFinite(x)) return "unavailable";
  return `${(x * 100).toFixed(2)}%`;
}

export function ParityApp() {
  const { publicKey } = useWallet();
  const [currency, setCurrency] = useState("SOL");
  const [data, setData] = useState<ParityPayload | null>(null);
  const [funding, setFunding] = useState<FundingPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hedge, setHedge] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [parityRes, fundingRes] = await Promise.all([
        fetch(`/api/parity?asset=${currency}`),
        fetch(`/api/funding?asset=${currency}`),
      ]);
      const parityJson = (await parityRes.json()) as ParityPayload;
      const fundingJson = (await fundingRes.json()) as FundingPayload;
      if (!parityJson.ok) throw new Error(parityJson.error ?? "parity unavailable");
      setData(parityJson);
      setFunding(fundingJson);
    } catch (e) {
      setData(null);
      setFunding(null);
      setError(e instanceof Error ? e.message : "unavailable");
    } finally {
      setLoading(false);
    }
  }, [currency]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadHedge = async () => {
    const q = new URLSearchParams({ amount: "100000000", side: "sell_sol" });
    if (publicKey) {
      q.set("address", publicKey.toBase58());
      q.set("taker", publicKey.toBase58());
    }
    const res = await fetch(`/api/hedge?${q}`);
    setHedge(await res.json());
  };

  const hl = funding?.hyperliquid;
  const vel = funding?.velocity;
  const board = funding?.coingecko?.rows ?? [];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">
            Trading · Put-call parity
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-white">ParityCarry</h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">
            Implied forward carry from Derive synthetics vs Hyperliquid and Drift
            (Velocity) funding — apples-to-apples rates with executable bid/ask.
          </p>
        </div>
        <WalletMultiButton />
      </header>

      <div className="flex flex-wrap gap-2">
        {["SOL", "ETH", "BTC"].map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCurrency(c)}
            className={`rounded-full px-4 py-2 text-sm ${
              currency === c ? "bg-cyan-400 text-black" : "bg-zinc-800 text-zinc-300"
            }`}
          >
            {c}
          </button>
        ))}
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-full border border-zinc-600 px-4 py-2 text-sm text-zinc-200"
        >
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>

      {error && <p className="text-sm text-amber-400">{error}</p>}

      {data && (
        <>
          <section className="grid gap-4 md:grid-cols-3">
            <Card title="Asset" value={data.asset} />
            <Card
              title="Derive index"
              value={data.index != null ? `$${data.index.toFixed(2)}` : data.indexLabel}
            />
            <Card
              title="Expiry / T"
              value={`${data.selectedExpiry ?? "—"} · T=${data.yearFraction?.toFixed(4) ?? "n/a"}`}
            />
          </section>

          {data.yearFractionReason && (
            <p className="text-sm text-amber-300">{data.yearFractionReason}</p>
          )}

          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
            <h2 className="text-sm font-medium text-zinc-300">Implied forward rates</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-zinc-500">
                  <tr>
                    <th className="py-2">Mode</th>
                    <th>Cross F</th>
                    <th>Formula F</th>
                    <th>Log r</th>
                    <th>Simple r</th>
                  </tr>
                </thead>
                <tbody>
                  {(["long", "short", "mid"] as const).map((m) => {
                    const side = data.sides[m];
                    return (
                      <tr key={m} className="border-t border-zinc-800">
                        <td className="py-2 text-zinc-300">
                          {m}
                          <div className="text-[11px] text-zinc-500">{side.syntheticLabel}</div>
                        </td>
                        <td>{side.crossForward?.toFixed(4) ?? "—"}</td>
                        <td>{side.formulaForward?.toFixed(4) ?? "—"}</td>
                        <td>{pct(side.crossRates.continuous)}</td>
                        <td>{pct(side.crossRates.simple)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <FundingCard title="Hyperliquid" series={hl} />
            <FundingCard title="Drift / Velocity" series={vel} />
          </section>

          <section className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-5">
            <h2 className="text-sm font-medium text-cyan-200">Spread panel</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs text-zinc-500">Mid carry − HL annualized</p>
                <p className="mt-1 text-2xl font-semibold text-white">
                  {pct(
                    data.sides.mid.crossRates.continuous != null &&
                      typeof hl?.annualized === "number"
                      ? data.sides.mid.crossRates.continuous - Number(hl.annualized)
                      : null,
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">Mid carry − Velocity annualized</p>
                <p className="mt-1 text-2xl font-semibold text-white">
                  {pct(
                    data.sides.mid.crossRates.continuous != null &&
                      typeof vel?.annualized === "number"
                      ? data.sides.mid.crossRates.continuous - Number(vel.annualized)
                      : null,
                  )}
                </p>
              </div>
            </div>
            <p className="mt-2 text-xs text-zinc-400">
              Positive means the options-implied carry is rich versus that venue&apos;s latest
              annualized funding run-rate. This is not a forecast that the next T of funding
              equals the last print.
            </p>
          </section>

          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
            <h2 className="text-sm font-medium text-zinc-300">
              CoinGecko derivatives board (raw funding as reported)
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              {String(funding?.coingecko?.formula ?? "")} OI percentile is cross-sectional across
              the live perpetual tickers returned for this coin.
            </p>
            <div className="mt-3 max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-zinc-900 text-zinc-500">
                  <tr>
                    <th className="py-1">Market</th>
                    <th>OI</th>
                    <th>OI %ile</th>
                    <th>Funding raw</th>
                    <th>Vol 24h</th>
                    <th>Spread</th>
                  </tr>
                </thead>
                <tbody>
                  {board.map((row) => (
                    <tr key={String(row.symbol ?? row.market)} className="border-t border-zinc-800">
                      <td className="py-1">{String(row.market ?? "—")}</td>
                      <td>
                        {row.openInterest != null
                          ? Number(row.openInterest).toLocaleString()
                          : "unavailable"}
                      </td>
                      <td>
                        {row.oiPercentileCrossSection != null
                          ? `${(Number(row.oiPercentileCrossSection) * 100).toFixed(0)}%`
                          : "—"}
                      </td>
                      <td>
                        {row.fundingRateAsReported != null
                          ? String(row.fundingRateAsReported)
                          : "unavailable"}
                      </td>
                      <td>
                        {row.volume24h != null
                          ? Number(row.volume24h).toLocaleString()
                          : "unavailable"}
                      </td>
                      <td>{row.spread != null ? String(row.spread) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-medium text-zinc-300">Solana hedge (Jupiter)</h2>
              <button
                type="button"
                onClick={() => void loadHedge()}
                className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black"
              >
                Quote 0.1 SOL → USDC
              </button>
            </div>
            {hedge && (
              <pre className="mt-3 max-h-56 overflow-auto rounded-lg bg-zinc-950 p-3 text-xs text-zinc-400">
                {JSON.stringify(hedge, null, 2)}
              </pre>
            )}
          </section>
        </>
      )}

      <footer className="border-t border-zinc-800 pt-4 text-center text-xs text-zinc-500">
        Data provided by CoinGecko · Derive options · Hyperliquid · Drift via Velocity · Jupiter
      </footer>
    </main>
  );
}

function Card({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
      <p className="text-[11px] uppercase tracking-wide text-zinc-500">{title}</p>
      <p className="mt-2 text-xl font-semibold text-white">{value}</p>
    </div>
  );
}

function FundingCard({
  title,
  series,
}: {
  title: string;
  series?: Record<string, unknown>;
}) {
  if (!series) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
        <h3 className="text-sm text-zinc-300">{title}</h3>
        <p className="mt-2 text-sm text-zinc-500">unavailable</p>
      </div>
    );
  }
  if (series.error || series.ok === false) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
        <h3 className="text-sm text-zinc-300">{title}</h3>
        <p className="mt-2 text-sm text-amber-400">
          unavailable: {String(series.error ?? "error")}
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
      <h3 className="text-sm text-zinc-300">{title}</h3>
      <dl className="mt-3 space-y-1 text-sm text-zinc-400">
        <div className="flex justify-between">
          <dt>Samples</dt>
          <dd className="text-zinc-200">{String(series.samples ?? "—")}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Hourly</dt>
          <dd className="text-zinc-200">
            {series.fundingRateHourly != null || series.hourlyFraction != null
              ? Number(series.fundingRateHourly ?? series.hourlyFraction).toExponential(3)
              : "—"}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>Annualized</dt>
          <dd className="text-zinc-200">{pct(series.annualized as number | null)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-[11px] text-zinc-500">{String(series.formula ?? series.source ?? "")}</p>
    </div>
  );
}
