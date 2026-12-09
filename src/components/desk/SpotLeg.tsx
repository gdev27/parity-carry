"use client";

import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { VersionedTransaction } from "@solana/web3.js";
import { SOLANA_ASSETS, type Asset } from "@/lib/assets";
import { jupiterImpactFraction, spotFillVersusIndex, type ReadResult } from "@/lib/read";
import type { JupiterExecutePayload, JupiterOrderPayload, ParityPayload } from "@/lib/types";
import { coins, money, parseAmount, pct, plainAmount } from "./format";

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

export default function SpotLeg({
  asset,
  parity,
  read,
}: {
  asset: Asset;
  parity: ParityPayload | null;
  read: ReadResult | null;
}) {
  const { publicKey, signTransaction, connected } = useWallet();
  const spot = SOLANA_ASSETS[asset];
  const [side, setSide] = useState<"buy" | "sell">(read?.recommendSpot ?? "buy");
  const [touched, setTouched] = useState(false);
  const [amount, setAmount] = useState("25");
  const [quote, setQuote] = useState<JupiterOrderPayload | null>(null);
  const [execution, setExecution] = useState<JupiterExecutePayload | null>(null);
  const [busy, setBusy] = useState<"quote" | "sign" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const suggestionKey = !read?.recommendSpot
    ? null
    : `${read.recommendSpot}:${read.recommendSpot === "buy" ? read.tradableNotional : read.coinsTradable}`;
  const [seenSuggestion, setSeenSuggestion] = useState<string | null>(null);
  if (!touched && suggestionKey !== seenSuggestion) {
    setSeenSuggestion(suggestionKey);
    setQuote(null);
    if (read?.recommendSpot === "buy" && read.tradableNotional != null) {
      setSide("buy");
      setAmount(plainAmount(read.tradableNotional, 2));
    } else if (read?.recommendSpot === "sell" && read.coinsTradable != null) {
      setSide("sell");
      setAmount(plainAmount(read.coinsTradable, 4));
    } else {
      setAmount("25");
    }
  }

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
          live: true,
          confirm: "SEND",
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
  const index = parity?.ok ? parity.index : null;
  const fill =
    quote?.ok
      ? spotFillVersusIndex({
          side,
          inAmount: parseAmount(quote.inDisplay),
          outAmount: parseAmount(quote.outDisplay),
          index,
          lockedDollars: read?.lockedDollars ?? null,
        })
      : null;
  const impact = quote?.ok ? jupiterImpactFraction(quote.priceImpactPct) : null;
  const wrapper =
    asset === "SOL"
      ? "This swap uses native SOL, the closest cash leg to the Derive index."
      : `This swap uses ${spot.label}. That token can trade away from the Derive index, so the fill is not a closed hedge.`;

  return (
    <section className="block">
      <div className="section-label">
        <h2>Spot</h2>
      </div>
      <p className="note">
        {wrapper}{" "}
        {read?.recommendSpot
          ? `The book says ${read.recommendSpot}. The amount is the size it can take.`
          : "No spot side is suggested. A swap here is only a coin trade."}
      </p>
      <div className="hedge-controls">
        <div className="side" role="group" aria-label="Spot side">
          <button
            type="button"
            className={side === "buy" ? "on" : ""}
            onClick={() => {
              setTouched(true);
              setSide("buy");
              setQuote(null);
            }}
          >
            Buy
          </button>
          <button
            type="button"
            className={side === "sell" ? "on" : ""}
            onClick={() => {
              setTouched(true);
              setSide("sell");
              setQuote(null);
            }}
          >
            Sell
          </button>
        </div>
        <label>
          Amount ({unit})
          <input
            inputMode="decimal"
            value={amount}
            onChange={(event) => {
              setTouched(true);
              setAmount(event.target.value);
              setQuote(null);
            }}
          />
        </label>
        <button type="button" className="text-btn" onClick={onQuote} disabled={busy !== null}>
          {busy === "quote" ? "Quoting" : "Paper quote"}
        </button>
        <button
          type="button"
          className="text-btn"
          onClick={() => {
            setArmed((current) => !current);
            setExecution(null);
          }}
        >
          {armed ? "Disarm live send" : "Arm live send"}
        </button>
        {armed && (
          <button type="button" className="solid accent" onClick={onSign} disabled={busy !== null || !connected || !quote?.ok}>
            {busy === "sign" ? "Sending" : "Send this swap"}
          </button>
        )}
      </div>
      <p className="note">
        A paper quote does not sign. Live send is a Solana mainnet swap through Jupiter, and it does not trade the Derive option.
        {armed && quote?.ok
          ? ` This would send ${quote.inDisplay ?? quote.inAmount} and receive ${quote.outDisplay ?? quote.outAmount}.`
          : ""}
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
            <dt>Price impact</dt>
            <dd className="num">{impact == null ? "—" : pct(impact)}</dd>
          </div>
        </dl>
      )}
      {fill?.price != null && (
        <p className="note">
          This quote prices {asset} at {money(fill.price, 2)}
          {index != null ? ` against the Derive index ${money(index, 2)}` : ""}.
          {fill.adverseDollars != null && fill.adverseDollars > 0
            ? ` It gives up ${money(fill.adverseDollars)} versus that index on ${coins(fill.coins)} ${asset}.`
            : fill.priceDelta != null && fill.coins != null
              ? ` It is ${money(Math.abs(fill.priceDelta) * fill.coins)} inside that index.`
              : ""}
          {fill.usesUpLock ? " That uses up the option lock." : ""}
        </p>
      )}
      {quote?.ok && quote.errorMessage && <p className="warn">{quote.errorMessage}</p>}
      {note && <p className="warn">{note}</p>}
      {execution && !execution.ok && <p className="warn">{execution.error}</p>}
      {execution?.ok && (
        <p className="note">
          {execution.status ?? "Submitted"}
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
