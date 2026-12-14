# Parity Carry

A desk for SOL, ETH, and BTC that says what the option market locks until expiry, and what perp funding only might pay over those same days. It reads the live Derive option book, marks the put-call parity forward, and sets that cash gap next to Hyperliquid and Velocity funding. CoinGecko perpetual funding is shown on its own, as reported. A connected Solana wallet can do the spot leg through Jupiter.

The page leads with a sentence: how far the forward is from spot, what remains after the bid-ask, how many coins the book can take, and whether that lock beats the 24-hour funding average. Yearly rates are secondary. A short expiry makes them look large.

Nothing on this page is a cached or invented quote. If a venue is down or a key is missing, that panel says so. `next build` does not call these APIs. The browser asks the route handlers after the desk loads.

## Host

Live desk: https://parity-carry.vercel.app

`npm run dev` is the local desk. Live send stays off until someone arms it on the page and confirms SEND. `COINGECKO_API_KEY` stays on the host. `JUPITER_API_KEY` is optional.

## How to read it

1. Pick SOL, ETH, or BTC. The size field, default $10,000, drives every dollar figure.
2. Read the sentence at the top. It separates the option gap, which is locked to expiry, from funding, which is a guess.
3. "If funding stays" shows the same lock against the latest hour, the 24-hour average, and zero funding. The average is the comparison in the sentence.
4. "What you could trade" names the listed strike and the coin size the quote can take. It is a recipe. The app does not send a Derive order.
5. Nearby expiries are badged by the largest locked dollar gap on your size. The desk opens on the nearest expiry that still has a lock after the spread. The nearer dates stay on the rail.
6. Quote the spot leg. The fill is compared with the Derive index. If that difference is larger than the option lock, the page says the swap uses it up. ETH is Wormhole ETH and BTC is Portal WBTC, so those swaps are not a closed hedge. SOL is native SOL.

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
| Derive | `POST https://api.derive.xyz/v3/public/get_all_instruments` | Live option names. The desk opens on the nearest expiry that still locks after the spread. A requested date is honored. |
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

The spread the desk uses is the executable simple gap after the bid-ask, minus a venue's funding over the same days. The yearly comparison uses the simple carry `(F − S) / (S · T)` against funding annualized by × 24 × 365. Parity's year fraction uses 365.25. CoinGecko is not part of that subtraction. The 24-hour average is the mean of the yearly rates already returned in the funding window. A bid or ask counts only when price and size are both positive, and the ticket is capped at that size.

## Solana hedge

Phantom and Solflare connect through the wallet adapter on mainnet. The hedge is a Jupiter swap, not a Derive order.

| Asset | Mint | Decimals |
| --- | --- | --- |
| SOL | `So11111111111111111111111111111111111111112` | 9 |
| ETH | Wormhole `7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs` | 8 |
| BTC | Portal WBTC `3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh` | 8 |
| USDC | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` | 6 |

Buy spends USDC for the asset. Sell does the reverse. Quote fetches an order without `taker`. Sign and send fetches a fresh order for the wallet, signs the versioned transaction, and posts it to Jupiter execute. That is a live mainnet swap, and it is only the spot leg.

The desk suggests buying spot when the short forward still clears funding, and selling spot when the long forward is still cheaper than funding. Otherwise it does not suggest a side. After a quote, the implied coin price is compared with the Derive index. The dollars given up on that fill are set next to the option lock.

RPC defaults to `https://api.mainnet-beta.solana.com`. Override it with `NEXT_PUBLIC_SOLANA_RPC`.

## Demo script

```bash
node scripts/probe.mjs
npm run dev
```

1. Open the desk and read the sentence for SOL, including the CoinGecko open-interest line. Change the size and watch the locked dollars move. A size of 0 keeps the last figures and says the size is unused.
2. Open another expiry. The badge marks the date with the largest lock on that size.
3. Paper-quote the spot leg. Arm live send only if you mean to trade. The second button sends the swap.
4. Switch to ETH and read the wrapper line. The swap is Wormhole ETH, not the Derive index.
5. Record this read if you want the sentence stored as a Solana memo. It does not trade.

The recording is https://youtu.be/n0NHM2dkgD8 (71 seconds, unlisted, anyone with the link).

The probe prints HTTP status and a one-line summary for Derive instruments, the nearest SOL ticker book, Hyperliquid, Velocity, and Jupiter. It calls CoinGecko derivatives only when `COINGECKO_API_KEY` is set, and it does not print the key. `npm test` runs the parity and read unit tests. `npm run check-secrets` checks that env files stay untracked and that `.gitignore` keeps `.env.example`.

## Screenshots


- `docs/01-parity-desk.png`
- `docs/02-funding-board.png`
- `docs/03-jupiter-hedge.png`

## Footer

The desk footer reads: Data provided by CoinGecko.
