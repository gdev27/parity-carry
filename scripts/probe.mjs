const post = async (url, body) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};
const get = async (url) => {
  const res = await fetch(url);
  return { status: res.status, json: await res.json().catch(() => null) };
};

const out = {};
out.derive = await post("https://api.derive.xyz/v3/public/get_all_instruments", {
  instrument_type: "option",
  currency: "SOL",
  expired: false,
  page: 1,
  page_size: 2,
});
out.hl = await post("https://api.hyperliquid.xyz/info", {
  type: "fundingHistory",
  coin: "SOL",
  startTime: Date.now() - 6 * 3600 * 1000,
});
out.velocity = await get("https://data.velocity.exchange/market/SOL-PERP/fundingRates");
out.jupiter = await get(
  "https://api.jup.ag/swap/v2/order?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=100000000",
);
if (process.env.COINGECKO_API_KEY) {
  const res = await fetch(
    "https://pro-api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd",
    { headers: { "x-cg-pro-api-key": process.env.COINGECKO_API_KEY } },
  );
  out.coingecko = { status: res.status, json: await res.json().catch(() => null) };
} else {
  out.coingecko = { skipped: true };
}
console.log(JSON.stringify(out, null, 2));
