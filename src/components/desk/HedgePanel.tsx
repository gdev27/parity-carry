"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { VersionedTransaction } from "@solana/web3.js";
import { SOLANA_ASSETS, USDC_DECIMALS, type Asset } from "@/lib/assets";
import { suggestSpotHedge } from "@/lib/parity";
import type { JupiterExecutePayload, JupiterOrderPayload, ParityPayload } from "@/lib/types";

function bytesFromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function base64FromBytes(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export default function HedgePanel({ asset, parity }: { asset: Asset; parity: ParityPayload | null }) {
  const { publicKey, signTransaction, connected } = useWallet();
  const spot = SOLANA_ASSETS[asset];
  const forward = parity?.ok ? (parity.sides.mid.crossForward ?? parity.sides.mid.formulaForward) : null;
  const suggestion = parity?.ok ? suggestSpotHedge(forward, parity.index) : null;
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [touched, setTouched] = useState(false);
  const [amount, setAmount] = useState("25");
  const [quote, setQuote] = useState<JupiterOrderPayload | null>(null);
  const [execution, setExecution] = useState<JupiterExecutePayload | null>(null);
  const [busy, setBusy] = useState<"quote" | "sign" | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setTouched(false);
    setQuote(null);
    setExecution(null);
    setNote(null);
  }, [asset]);

  useEffect(() => {
    if (touched || !suggestion || !parity?.ok || parity.asset !== asset) return;
    setSide(suggestion);
  }, [asset, parity, suggestion, touched]);

  async function quoteOrder(taker: string | null) {
    const params = new URLSearchParams({ asset, side, amount });
    if (taker) params.set("taker", taker);
    const response = await fetch(`/api/jupiter/order?${params.toString()}`);
    return (await response.json()) as JupiterOrderPayload;
  }

  async function onQuote() {
    setBusy("quote");
    setExecution(null);
    setNote(null);
    try {
      setQuote(await quoteOrder(null));
    } catch (error) {
      setQuote({ ok: false, error: error instanceof Error ? error.message : "Quote failed" });
    } finally {
      setBusy(null);
    }
  }

  async function onSign() {
    if (!publicKey || !signTransaction) {
      setNote("Connect Phantom or Solflare before signing.");
      return;
    }
    setBusy("sign");
    setNote(null);
    setExecution(null);
    try {
      const order = await quoteOrder(publicKey.toBase58());
      setQuote(order);
      if (!order.ok || !order.transaction || !order.requestId) {
        setNote(order.errorMessage || order.error || "Jupiter returned a quote without a transaction.");
        return;
      }
      const transaction = VersionedTransaction.deserialize(bytesFromBase64(order.transaction));
      const signed = await signTransaction(transaction);
      const response = await fetch("/api/jupiter/execute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          signedTransaction: base64FromBytes(signed.serialize()),
          requestId: order.requestId,
        }),
      });
      setExecution((await response.json()) as JupiterExecutePayload);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Signing failed");
    } finally {
      setBusy(null);
    }
  }

  const unit = side === "buy" ? "USDC" : asset;
  const suggestionText =
    suggestion === "buy"
      ? "Mid forward is above the index. Cash-and-carry against a short synthetic buys spot."
      : suggestion === "sell"
        ? "Mid forward is below the index. The matching spot hedge sells the asset for USDC."
        : "No mid forward to compare with the index.";

  return (
    <section className="panel hedge">
      <div className="panel-head">
        <div>
          <h2>Jupiter hedge</h2>
          <p className="source">GET https://api.jup.ag/swap/v2/order · POST /swap/v2/execute</p>
        </div>
        <WalletMultiButton />
      </div>
      <p className="fine">
        Solana mainnet swap into {spot.label}. This is not a Derive fill. Signing sends a live transaction.
        {connected && publicKey ? ` Wallet ${publicKey.toBase58()}` : ""}
      </p>
      <p className="suggestion">{suggestionText}</p>
      <div className="hedge-controls">
        <div className="segment">
          <button
            type="button"
            className={side === "buy" ? "on" : ""}
            onClick={() => {
              setTouched(true);
              setSide("buy");
            }}
          >
            Buy spot
          </button>
          <button
            type="button"
            className={side === "sell" ? "on" : ""}
            onClick={() => {
              setTouched(true);
              setSide("sell");
            }}
          >
            Sell spot
          </button>
        </div>
        <label>
          Amount ({unit})
          <input
            inputMode="decimal"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              setQuote(null);
            }}
          />
        </label>
        <button type="button" className="solid" onClick={onQuote} disabled={busy !== null}>
          {busy === "quote" ? "Quoting…" : "Quote"}
        </button>
        <button type="button" className="solid accent" onClick={onSign} disabled={busy !== null || !connected}>
          {busy === "sign" ? "Signing…" : "Sign and send"}
        </button>
      </div>
      <p className="fine">
        Buy spends USDC ({USDC_DECIMALS} decimals) for {spot.label} ({spot.decimals} decimals). Sell does the reverse.
        The quote omits the taker, so it has no transaction. Sign requests a fresh order for the connected wallet.
      </p>
      {quote && !quote.ok && <p className="warn">{quote.error}</p>}
      {quote?.ok && (
        <dl className="quote-dl">
          <div>
            <dt>In</dt>
            <dd className="num">{quote.inDisplay ?? quote.inAmount}</dd>
          </div>
          <div>
            <dt>Out</dt>
            <dd className="num">{quote.outDisplay ?? quote.outAmount}</dd>
          </div>
          <div>
            <dt>Router</dt>
            <dd>{quote.router ?? "—"}</dd>
          </div>
          <div>
            <dt>Price impact</dt>
            <dd className="num">{quote.priceImpactPct ?? "—"}</dd>
          </div>
          <div>
            <dt>Route</dt>
            <dd>{quote.route && quote.route.length > 0 ? quote.route.map((hop) => hop.label).join(" · ") : "—"}</dd>
          </div>
        </dl>
      )}
      {quote?.ok && quote.errorMessage && <p className="warn">{quote.errorMessage}</p>}
      {note && <p className="warn">{note}</p>}
      {execution && !execution.ok && <p className="warn">{execution.error}</p>}
      {execution?.ok && (
        <p className="fine">
          Jupiter status {execution.status ?? "unknown"}
          {execution.signature ? (
            <>
              {" "}
              ·{" "}
              <a href={`https://solscan.io/tx/${execution.signature}`} target="_blank" rel="noreferrer">
                {execution.signature}
              </a>
            </>
          ) : null}
        </p>
      )}
    </section>
  );
}
