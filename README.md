# Parity Carry

A dark trading desk for SOL, ETH, and BTC. It reads live Derive option books, builds the put-call parity forward, and sets that carry next to Hyperliquid and Velocity perpetual funding. CoinGecko perpetual funding is shown raw. A connected Solana wallet can hedge spot through Jupiter.

Nothing on this page is a cached or invented quote. If a venue is down or a key is missing, that panel says so. `next build` does not call these APIs. The browser asks the route handlers after the desk loads.

## Run

```bash
cp .env.example .env
npm install
npm test
npm run check-secrets
node scripts/probe.mjs
npm run dev
```

`COINGECKO_API_KEY` is server-only. Leave it empty and the CoinGecko board reports that the key is unset. `JUPITER_API_KEY` is optional and is sent as `x-api-key` when present.

## Endpoints

| Venue | Call | What the desk uses |
| --- | --- | --- |
| Derive | `POST https://api.derive.xyz/v3/public/get_all_instruments` | Live option names. The nearest expiry with at least one hour left is selected. |
| Derive | `POST https://api.derive.xyz/v3/public/get_tickers` | `a` ask, `b` bid, `I` index, `M` mark, `option_pricing` as reported. A bid or ask counts only when price and size are both positive. |
| Hyperliquid | `POST https://api.hyperliquid.xyz/info` `{"type":"fundingHistory","coin":"SOL","startTime":ms}` | `fundingRate` is an hourly fraction. Annualized = that fraction × 24 × 365. |
| Velocity | `GET https://data.velocity.exchange/market/SOL-PERP/fundingRates` | Also `BTC-PERP` and `ETH-PERP`. `hourly fraction = fundingRate / oraclePriceTwap`, then × 24 × 365. `data.api.drift.trade` is not used. |
| CoinGecko Pro | `GET https://pro-api.coingecko.com/api/v3/derivatives` with header `x-cg-pro-api-key` | Perpetual `funding_rate` as reported. It is not annualized. |
| Jupiter | `GET https://api.jup.ag/swap/v2/order` | Quote, and a transaction when `taker` is the connected wallet. |
| Jupiter | `POST https://api.jup.ag/swap/v2/execute` | Lands the signed transaction. |

App routes, all `cache: no-store`: `/api/parity`, `/api/funding`, `/api/jupiter/order`, `/api/jupiter/execute`.

## Parity math

For each strike, the long synthetic is call ask minus put bid, the short synthetic is call bid minus put ask, and the mid synthetic uses the two mids. The long, short, and mid forwards are the strikes where those synthetics cross zero, interpolated between the surrounding strikes. The desk also shows `F = K + (C − P)` at the listed strike nearest the Derive index `I`.

Time is year fraction `T` on an ACT/365.25 basis. The continuous carry is `ln(F / S) / T` and the simple carry is `(F − S) / (S · T)`. `S` is the Derive index. Expiries inside one hour, or already past, do not get a rate.

The spread panel is the continuous parity rate minus a venue's annualized funding. Parity uses 365.25. Funding uses × 24 × 365. CoinGecko is not part of that subtraction.

## Solana hedge

Phantom and Solflare connect through the wallet adapter on mainnet. The hedge is a Jupiter swap, not a Derive order.

| Asset | Mint | Decimals |
| --- | --- | --- |
| SOL | `So11111111111111111111111111111111111111112` | 9 |
| ETH | Wormhole `7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs` | 8 |
| BTC | Portal WBTC `3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh` | 8 |
| USDC | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` | 6 |

Buy spends USDC for the asset. Sell does the reverse. Quote fetches an order without `taker`. Sign and send fetches a fresh order for the wallet, signs the versioned transaction, and posts it to Jupiter execute. That is a live mainnet swap.

When the mid forward is above the index, the desk suggests buying spot. When it is below, it suggests selling spot. The toggle stays under your control.

RPC defaults to `https://api.mainnet-beta.solana.com`. Override it with `NEXT_PUBLIC_SOLANA_RPC`.

## Demo script

```bash
node scripts/probe.mjs
```

The probe prints HTTP status and a one-line summary for Derive instruments, the nearest SOL ticker book, Hyperliquid, Velocity, and Jupiter. It calls CoinGecko derivatives only when `COINGECKO_API_KEY` is set, and it does not print the key. `npm test` runs the parity and atom unit tests. `npm run check-secrets` checks that env files stay untracked and that `.gitignore` keeps `.env.example`.

## Screenshots

Add 2–4 captures under `docs/` before submission:

- `docs/01-parity-desk.png`
- `docs/02-funding-board.png`
- `docs/03-jupiter-hedge.png`

## Footer

The desk footer reads: Data provided by CoinGecko.
