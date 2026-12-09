"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useCallback, useEffect, useState } from "react";

type ParityPayload = {
  currency: string;
  spot: number;
  deriveIndex: number | null;
  indexGapBps: number | null;
  indexGapWarning?: boolean;
  expiryUnix: number;
  T: number;
  rates: Record<
    string,
    { F: number; log: number | null; simple: number | null } | null
  >;
  funding: {
    hyperliquid: Record<string, unknown>;
    driftVelocity: Record<string, unknown>;
  };
  spread: { impliedMinusHlAnnualized: number | null; note: string };
  derivativesBoard: Array<Record<string, unknown>>;
  oiPercentileNote: string;
  error?: string;
};

function pct(x: number | null | undefined) {
  if (x == null || !Number.isFinite(x)) return "unavailable";
  return `${(x * 100).toFixed(2)}%`;
}

export function ParityApp() {
  const { publicKey } = useWallet();
  const [currency, setCurrency] = useState("SOL");
  const [data, setData] = useState<ParityPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hedge, setHedge] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/parity?currency=${currency}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "unavailable");
      setData(json);
    } catch (e) {
      setData(null);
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

  const hl = data?.funding?.hyperliquid as {
    sampleSize?: number;
    realizedSum?: number;
    latestAnnualized?: number;
    hourlyStdev?: number;
    note?: string;
    error?: string;
  } | undefined;
  const vel = data?.funding?.driftVelocity as {
    sampleSize?: number;
    realizedSum?: number;
    latestAnnualized?: number;
    hourlyStdev?: number;
    note?: string;
    error?: string;
  } | undefined;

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
            <Card title="CoinGecko spot" value={`$${data.spot.toFixed(2)}`} />
            <Card
              title="Derive index"
              value={data.deriveIndex != null ? `$${data.deriveIndex.toFixed(2)}` : "unavailable"}
            />
            <Card
              title="Spot vs index"
              value={
                data.indexGapBps != null ? `${data.indexGapBps.toFixed(1)} bps` : "unavailable"
              }
              warn={data.indexGapWarning}
            />
          </section>

          {data.indexGapWarning && (
            <p className="text-sm text-amber-300">
              Spot-source gap &gt; 50 bps — part of the basis is CoinGecko vs Derive
              index, not pure carry.
            </p>
          )}

          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
            <h2 className="text-sm font-medium text-zinc-300">
              Implied forward rates (T={data.T.toFixed(4)}y)
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-zinc-500">
                  <tr>
                    <th className="py-2">Mode</th>
                    <th>F</th>
                    <th>Log r</th>
                    <th>Simple r</th>
                  </tr>
                </thead>
                <tbody>
                  {(["longExecutable", "shortExecutable", "mid"] as const).map((m) => {
                    const r = data.rates[m];
                    return (
                      <tr key={m} className="border-t border-zinc-800">
                        <td className="py-2 text-zinc-300">{m}</td>
                        <td>{r?.F != null ? r.F.toFixed(4) : "—"}</td>
                        <td>{pct(r?.log ?? null)}</td>
                        <td>{pct(r?.simple ?? null)}</td>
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
            <p className="mt-2 text-2xl font-semibold text-white">
              {pct(data.spread.impliedMinusHlAnnualized)}
            </p>
            <p className="mt-2 text-xs text-zinc-400">{data.spread.note}</p>
          </section>

          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
            <h2 className="text-sm font-medium text-zinc-300">
              CoinGecko derivatives board (raw funding as reported)
            </h2>
            <p className="mt-1 text-xs text-zinc-500">{data.oiPercentileNote}</p>
            <div className="mt-3 max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-zinc-900 text-zinc-500">
                  <tr>
                    <th className="py-1">Market</th>
                    <th>OI</th>
                    <th>OI %ile</th>
                    <th>Funding raw</th>
                    <th>Vol 24h</th>
                  </tr>
                </thead>
                <tbody>
                  {data.derivativesBoard.map((row) => (
                    <tr key={String(row.symbol)} className="border-t border-zinc-800">
                      <td className="py-1">{String(row.market)}</td>
                      <td>{Number(row.open_interest).toLocaleString()}</td>
                      <td>
                        {row.oiPercentileCrossSection != null
                          ? Number(row.oiPercentileCrossSection).toFixed(0)
                          : "—"}
                      </td>
                      <td>{String(row.funding_rate_raw)}</td>
                      <td>{Number(row.volume_24h).toLocaleString()}</td>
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
            <p className="mt-2 text-xs text-zinc-500">
              Connect wallet to attach taker for a signable Jupiter transaction. Quote
              works without a wallet.
            </p>
          </section>
        </>
      )}

      <footer className="border-t border-zinc-800 pt-4 text-center text-xs text-zinc-500">
        Data provided by CoinGecko · Derive options · Hyperliquid · Drift via Velocity ·
        Jupiter
      </footer>
    </main>
  );
}

function Card({
  title,
  value,
  warn,
}: {
  title: string;
  value: string;
  warn?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
      <p className="text-[11px] uppercase tracking-wide text-zinc-500">{title}</p>
      <p className={`mt-2 text-xl font-semibold ${warn ? "text-amber-300" : "text-white"}`}>
        {value}
      </p>
    </div>
  );
}

function FundingCard({
  title,
  series,
}: {
  title: string;
  series?: {
    sampleSize?: number;
    realizedSum?: number;
    latestAnnualized?: number;
    hourlyStdev?: number;
    note?: string;
    error?: string;
  };
}) {
  if (!series) return null;
  if (series.error) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
        <h3 className="text-sm text-zinc-300">{title}</h3>
        <p className="mt-2 text-sm text-amber-400">unavailable: {series.error}</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
      <h3 className="text-sm text-zinc-300">{title}</h3>
      <dl className="mt-3 space-y-1 text-sm text-zinc-400">
        <div className="flex justify-between">
          <dt>Samples</dt>
          <dd className="text-zinc-200">{series.sampleSize ?? "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Realized sum (window)</dt>
          <dd className="text-zinc-200">{pct(series.realizedSum ?? null)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Latest ann. run-rate</dt>
          <dd className="text-zinc-200">{pct(series.latestAnnualized ?? null)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Hourly σ</dt>
          <dd className="text-zinc-200">
            {series.hourlyStdev != null ? series.hourlyStdev.toExponential(2) : "—"}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-[11px] text-zinc-500">{series.note}</p>
    </div>
  );
}
