const BASE = "https://api.jup.ag/swap/v2";

export async function jupiterOrder(params: {
  inputMint: string;
  outputMint: string;
  amount: string;
  taker?: string;
}) {
  const url = new URL(`${BASE}/order`);
  url.searchParams.set("inputMint", params.inputMint);
  url.searchParams.set("outputMint", params.outputMint);
  url.searchParams.set("amount", params.amount);
  if (params.taker) url.searchParams.set("taker", params.taker);
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.JUPITER_API_KEY) headers["x-api-key"] = process.env.JUPITER_API_KEY;
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`Jupiter ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<{
    inAmount?: string;
    outAmount?: string;
    feeBps?: number;
    transaction?: string | null;
    router?: string;
  }>;
}

export const MINTS = {
  SOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
};
