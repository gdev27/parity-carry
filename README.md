# ParityCarry

**Long Tail · Trading & Financial Markets** — implied forward carry from Derive put-call parity vs Hyperliquid and Drift (Velocity) perpetual funding.

## Quick start

```bash
cp .env.example .env.local
# COINGECKO_API_KEY=…
npm install
npm run dev
npm test
npm run probe
npm run check-secrets
```

## How CoinGecko API is used

| Endpoint | Why |
| --- | --- |
| `/simple/price` | Spot `S` for carry math |
| `/derivatives` | Cross-venue perpetual board (OI, volume, raw funding as reported) |
| `/onchain/wallets/{address}/balances` | Solana spot exposure |
| `/onchain/networks/solana/tokens/{mint}/pools` | Pool `reserve_in_usd` depth context |
| `/onchain/.../pools/{pool}/ohlcv/{tf}` | Separate OHLCV depth context |

Funding on the CoinGecko board is shown **raw / as reported** and is not annualized by guesswork.

## How Solana is used

- Phantom / Solflare wallet connect
- CoinGecko Solana wallet balances + pool liquidity
- Jupiter Swap API v2 quote (and signable order when `taker` is set)
- Drift funding via Velocity Data API (`data.velocity.exchange`) — Solana perp venue

## Demo script (< 3 min)

1. Select SOL → show spot vs Derive index gap warning if any.
2. Read long-executable implied forward rate.
3. Compare Hyperliquid + Drift/Velocity realized funding over matching `T`.
4. Point at spread panel and CG derivatives board (raw funding).
5. Connect wallet → Jupiter hedge quote for 0.1 SOL.

## Data-source notes (live probe)

- Derive REST: `https://api.derive.xyz/v3`
- Hyperliquid `fundingHistory.fundingRate` = hourly fraction
- Drift host `data.api.drift.trade` may not resolve; use `https://data.velocity.exchange/market/{SYMBOL}/fundingRates` with `hourly = fundingRate / oraclePriceTwap`
