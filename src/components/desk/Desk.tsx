"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { ASSETS, type Asset } from "@/lib/assets";
import { blankFunding } from "@/lib/blanks";
import { buildRead } from "@/lib/read";
import type { FundingPayload, ParityPayload } from "@/lib/types";
import Book from "./Book";
import { expiryLabel, parseAmount } from "./format";
import OtherVenues from "./OtherVenues";
import Providers from "./Providers";
import Readout from "./Readout";
import SpotLeg from "./SpotLeg";

function clock(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function latestStamp(parity: ParityPayload | null, funding: FundingPayload | null): string | null {
  const stamps = [parity?.fetchedAt, funding?.fetchedAt].filter((value): value is string => Boolean(value));
  if (stamps.length === 0) return null;
  return stamps.sort().at(-1) ?? null;
}

function DeskInner() {
  const [asset, setAsset] = useState<Asset>("SOL");
  const [expiry, setExpiry] = useState<string | null>(null);
  const [notionalText, setNotionalText] = useState("10000");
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
      setFunding(blankFunding(nextAsset, message));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const run = () => {
      if (document.visibilityState === "hidden") return;
      void load(asset, expiry).then(() => {
        if (ignore) return;
      });
    };
    const timer = window.setTimeout(run, 0);
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      ignore = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [asset, expiry, load]);

  const typedNotional = parseAmount(notionalText);
  const [heldNotional, setHeldNotional] = useState(10000);
  if (typedNotional != null && typedNotional > 0 && typedNotional !== heldNotional) {
    setHeldNotional(typedNotional);
  }
  const sizeUnused = typedNotional == null || typedNotional <= 0;
  const notional = sizeUnused ? heldNotional : typedNotional;
  const shown = parity && parity.asset === asset ? parity : null;
  const shownFunding = funding && funding.asset === asset ? funding : null;
  const read = useMemo(() => {
    if (!shown?.ok) return null;
    return buildRead({
      spot: shown.index,
      midForward: shown.sides.mid.crossForward ?? shown.sides.mid.formulaForward,
      yearFraction: shown.yearFraction,
      notional,
      rows: shown.chain,
      venues: [
        {
          id: "hyperliquid",
          latest: shownFunding?.hyperliquid.ok ? shownFunding.hyperliquid.annualized : null,
          average: shownFunding?.hyperliquid.ok ? shownFunding.hyperliquid.averageAnnualized : null,
        },
        {
          id: "velocity",
          latest: shownFunding?.velocity.ok ? shownFunding.velocity.annualized : null,
          average: shownFunding?.velocity.ok ? shownFunding.velocity.averageAnnualized : null,
        },
      ],
    });
  }, [shown, shownFunding, notional]);

  const stamp = clock(latestStamp(shown, shownFunding));
  const healthy = Boolean(shown?.ok || shownFunding?.ok);
  const dot = busy ? "wait" : healthy ? "live" : shown || shownFunding ? "down" : "wait";

  return (
    <div className="sheet" aria-busy={busy}>
      <header className="bar">
        <h1>Parity Carry</h1>
        <div className="assets" role="tablist" aria-label="Asset">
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
        <label>
          <select
            aria-label="Expiry"
            value={expiry ?? (shown?.ok ? shown.selectedExpiry ?? "" : "")}
            onChange={(event) => {
              setParity(null);
              setExpiry(event.target.value);
            }}
            disabled={!shown?.ok || shown.expiries.length === 0}
          >
            {(shown?.ok ? shown.expiries : []).map((item) => (
              <option key={item.date} value={item.date}>
                {expiryLabel(item.date)}
              </option>
            ))}
          </select>
        </label>
        <label className="size-input">
            <i>$</i>
            <input
              inputMode="decimal"
              aria-label="Size in dollars"
              value={notionalText}
              onChange={(event) => setNotionalText(event.target.value)}
            />
        </label>
        {sizeUnused ? <span className="status">That size is unused. Figures stay on the last size.</span> : null}
        <div className="bar-end">
          <span className="status">
            <i className={`dot ${dot}`} />
            {busy ? "Refreshing" : stamp ? stamp : "Waiting"}
          </span>
          <button type="button" className="text-btn" onClick={() => void load(asset, expiry)} disabled={busy}>
            Refresh
          </button>
          <WalletMultiButton />
        </div>
      </header>
      <Readout
        asset={asset}
        parity={shown}
        funding={shownFunding}
        read={read}
        notional={notional}
        onExpiry={(date) => {
          setParity(null);
          setExpiry(date);
        }}
      />
      <SpotLeg key={`${asset}-${shown?.ok ? shown.selectedExpiry : "none"}`} asset={asset} parity={shown} read={read} />
      <Book
        parity={shown}
        strike={read?.lockedFraction != null && read.lockedFraction > 0 ? (read.ticket?.strike ?? null) : null}
      />
      <OtherVenues view={shownFunding?.coingecko ?? null} />
      <footer className="foot">
        <strong>Data provided by CoinGecko</strong>
        <span>Derive options · Hyperliquid · Velocity · Jupiter</span>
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
