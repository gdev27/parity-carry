import { SOLANA_ASSETS, USDC_DECIMALS, USDC_MINT, type Asset } from "../assets";
import { decimalToAtoms, formatAtoms } from "../atoms";
import { isSolanaPubkey } from "../pubkey";
import type { JupiterExecutePayload, JupiterOrderPayload, JupiterRouteHop } from "../types";

const ORDER_URL = "https://api.jup.ag/swap/v2/order";
const EXECUTE_URL = "https://api.jup.ag/swap/v2/execute";

function jupiterHeaders(jsonBody: boolean): Headers {
  const headers = new Headers({ accept: "application/json" });
  if (jsonBody) headers.set("content-type", "application/json");
  const key = process.env.JUPITER_API_KEY;
  if (key) headers.set("x-api-key", key);
  return headers;
}

function routeHops(plan: unknown): JupiterRouteHop[] {
  if (!Array.isArray(plan)) return [];
  return plan.slice(0, 8).map((hop) => {
    const record = hop && typeof hop === "object" ? hop : {};
    const info = "swapInfo" in record && record.swapInfo && typeof record.swapInfo === "object" ? record.swapInfo : {};
    const label = "label" in info && typeof info.label === "string" ? info.label : "route";
    const percent = "percent" in record && typeof record.percent === "number" ? record.percent : null;
    return { label, percent };
  });
}

export async function loadJupiterOrder(
  asset: Asset,
  side: "buy" | "sell",
  amount: string,
  taker: string | null,
): Promise<JupiterOrderPayload> {
  const spot = SOLANA_ASSETS[asset];
  const inputMint = side === "buy" ? USDC_MINT : spot.mint;
  const outputMint = side === "buy" ? spot.mint : USDC_MINT;
  const inputDecimals = side === "buy" ? USDC_DECIMALS : spot.decimals;
  const outputDecimals = side === "buy" ? spot.decimals : USDC_DECIMALS;
  const atoms = decimalToAtoms(amount, inputDecimals);
  if (!atoms) return { ok: false, error: "Amount must be a positive number within the token decimals" };
  if (taker && !isSolanaPubkey(taker)) return { ok: false, error: "taker is not a Solana public key" };

  const params = new URLSearchParams({ inputMint, outputMint, amount: atoms });
  if (taker) params.set("taker", taker);

  try {
    const response = await fetch(`${ORDER_URL}?${params.toString()}`, {
      headers: jupiterHeaders(false),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const text = await response.text();
    if (!response.ok) {
      return { ok: false, error: `Jupiter order HTTP ${response.status}: ${text.slice(0, 280)}` };
    }
    const order: unknown = JSON.parse(text);
    if (!order || typeof order !== "object") return { ok: false, error: "Jupiter order was not an object" };
    const inAmount = "inAmount" in order && typeof order.inAmount === "string" ? order.inAmount : null;
    const outAmount = "outAmount" in order && typeof order.outAmount === "string" ? order.outAmount : null;
    if (!inAmount || !outAmount) return { ok: false, error: "Jupiter order missing inAmount or outAmount" };
    const transaction = "transaction" in order && typeof order.transaction === "string" ? order.transaction : null;
    const errorCode =
      "errorCode" in order && (typeof order.errorCode === "string" || typeof order.errorCode === "number")
        ? order.errorCode
        : null;
    const errorMessage = "errorMessage" in order && typeof order.errorMessage === "string" ? order.errorMessage : null;
    return {
      ok: true,
      asset,
      side,
      inputMint,
      outputMint,
      inAmount,
      outAmount,
      inDisplay: formatAtoms(inAmount, inputDecimals),
      outDisplay: formatAtoms(outAmount, outputDecimals),
      priceImpactPct: "priceImpactPct" in order && typeof order.priceImpactPct === "string" ? order.priceImpactPct : null,
      router: "router" in order && typeof order.router === "string" ? order.router : null,
      requestId: "requestId" in order && typeof order.requestId === "string" ? order.requestId : null,
      transaction: transaction && transaction.length > 0 ? transaction : null,
      errorCode,
      errorMessage,
      route: routeHops("routePlan" in order ? order.routePlan : null),
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Jupiter order failed" };
  }
}

export async function executeJupiterOrder(signedTransaction: string, requestId: string): Promise<JupiterExecutePayload> {
  if (!/^[A-Za-z0-9+/=]+$/.test(signedTransaction) || signedTransaction.length > 20_000) {
    return { ok: false, error: "signedTransaction is not a base64 transaction" };
  }
  if (!requestId || requestId.length > 200) return { ok: false, error: "requestId is missing" };
  try {
    const response = await fetch(EXECUTE_URL, {
      method: "POST",
      headers: jupiterHeaders(true),
      body: JSON.stringify({ signedTransaction, requestId }),
      cache: "no-store",
      signal: AbortSignal.timeout(40_000),
    });
    const text = await response.text();
    if (!response.ok) return { ok: false, error: `Jupiter execute HTTP ${response.status}: ${text.slice(0, 280)}` };
    const payload: unknown = JSON.parse(text);
    if (!payload || typeof payload !== "object") return { ok: false, error: "Jupiter execute was not an object" };
    return {
      ok: true,
      status: "status" in payload && typeof payload.status === "string" ? payload.status : null,
      signature: "signature" in payload && typeof payload.signature === "string" ? payload.signature : null,
      code: "code" in payload && typeof payload.code === "number" ? payload.code : null,
      totalInputAmount: "totalInputAmount" in payload && typeof payload.totalInputAmount === "string" ? payload.totalInputAmount : null,
      totalOutputAmount:
        "totalOutputAmount" in payload && typeof payload.totalOutputAmount === "string" ? payload.totalOutputAmount : null,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Jupiter execute failed" };
  }
}
