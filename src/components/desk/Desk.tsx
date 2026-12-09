"use client";

import { useCallback, useEffect, useState } from "react";
import { ASSETS, type Asset } from "@/lib/assets";
import type { FundingPayload, ParityPayload } from "@/lib/types";
import FundingBoard from "./FundingBoard";
import HedgePanel from "./HedgePanel";
import ParityPanel from "./ParityPanel";
import Providers from "./Providers";
import SpreadPanel from "./SpreadPanel";

function DeskInner() {
  const [asset, setAsset] = useState<Asset>("SOL");
  const [expiry, setExpiry] = useState<string | null>(null);
  const [parity, setParity] = useState<ParityPayload | null>(null);
  const [funding, setFunding] = useState<FundingPayload | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (nextAsset: Asset, nextExpiry: string | null) => {
    setBusy(true);
    const parityParams = new URLSearchParams({ asset: nextAsset });
    if (nextExpiry) parityParams.set("expiry", nextExpiry);
    try {
      const [parityResponse, fundingResponse] = await Promise.all([
        fetch(`/api/parity?${parityParams.toString()}`),
        fetch(`/api/funding?asset=${nextAsset}`),
      ]);
      setParity((await parityResponse.json()) as ParityPayload);
      setFunding((await fundingResponse.json()) as FundingPayload);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Desk request failed";
      setParity(null);
      setFunding({
        ok: false,
        error: message,
        asset: nextAsset,
        fetchedAt: new Date().toISOString(),
        hyperliquid: {
          ok: false,
          error: message,
          source: "",
          timeMs: null,
          fundingRateHourly: null,
          annualized: null,
          premiumAsReported: null,
          samples: 0,
          windowStartMs: Date.now(),
          formula: "",
        },
        velocity: {
          ok: false,
          error: message,
          source: "",
          timeMs: null,
          symbol: null,
          fundingRate: null,
          oraclePriceTwap: null,
          hourlyFraction: null,
          annualized: null,
          formula: "",
        },
        coingecko: { ok: false, error: message, source: "", rows: [], formula: "" },
      });
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load(asset, expiry);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [asset, expiry, load]);

  return (
    <div className="desk">
      <header className="desk-bar">
        <div className="brand">
          <span className="mark">PC</span>
          <div>
            <strong>Parity Carry</strong>
            <p>Options synthetic versus perp funding</p>
          </div>
        </div>
        <div className="segment" role="tablist" aria-label="Asset">
          {ASSETS.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={item === asset}
              className={item === asset ? "on" : ""}
              onClick={() => {
                setExpiry(null);
                setParity(null);
                setFunding(null);
                setAsset(item);
              }}
            >
              {item}
            </button>
          ))}
        </div>
        <button type="button" className="solid" onClick={() => void load(asset, expiry)} disabled={busy}>
          {busy ? "Refreshing…" : "Refresh"}
        </button>
      </header>
      <main className="desk-grid">
        <ParityPanel
          parity={parity && parity.asset === asset ? parity : null}
          expiry={expiry}
          onExpiry={(date) => setExpiry(date)}
        />
        <FundingBoard funding={funding && funding.asset === asset ? funding : null} />
        <SpreadPanel
          parity={parity && parity.asset === asset ? parity : null}
          funding={funding && funding.asset === asset ? funding : null}
        />
        <HedgePanel key={asset} asset={asset} parity={parity && parity.asset === asset ? parity : null} />
      </main>
      <footer className="desk-foot">
        <strong>Data provided by CoinGecko</strong>
        <span>Derive options · Hyperliquid funding · Velocity funding · Jupiter spot</span>
      </footer>
    </div>
  );
}

export default function Desk() {
  return (
    <Providers>
      <DeskInner />
    </Providers>
  );
}
