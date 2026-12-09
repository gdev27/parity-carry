import type { Asset } from "./assets";
import type { ForwardSide } from "./parity";

export interface ExpiryChoice {
  date: string;
  expiryMs: number;
  instrumentCount: number;
}

export interface ChainRow {
  strike: number;
  callBid: number | null;
  callAsk: number | null;
  callBidSize: number | null;
  callAskSize: number | null;
  putBid: number | null;
  putAsk: number | null;
  putBidSize: number | null;
  putAskSize: number | null;
  longSynthetic: number | null;
  shortSynthetic: number | null;
  midSynthetic: number | null;
  callMark: number | null;
  putMark: number | null;
  callIv: number | null;
  venueForward: number | null;
}

export interface TermPoint {
  date: string;
  expiryMs: number;
  days: number | null;
  index: number | null;
  side: "rich" | "cheap" | null;
  strike: number | null;
  executablePercent: number | null;
  quotedCoins: number | null;
  error?: string;
}

export interface ParityPayload {
  ok: boolean;
  error?: string;
  asset: Asset;
  fetchedAt: string;
  asOfMs: number;
  index: number | null;
  indexDistinct: number;
  indexLabel: string;
  selectedExpiry: string | null;
  expiryMs: number | null;
  yearFraction: number | null;
  yearFractionReason: string | null;
  expiries: ExpiryChoice[];
  chain: ChainRow[];
  term: TermPoint[];
  sides: {
    long: ForwardSide;
    short: ForwardSide;
    mid: ForwardSide;
  };
  sources: {
    instruments: string;
    tickers: string;
  };
}

export interface FundingPrint {
  timeMs: number;
  annualized: number;
}

export interface HyperliquidView {
  ok: boolean;
  error?: string;
  source: string;
  timeMs: number | null;
  fundingRateHourly: number | null;
  annualized: number | null;
  averageAnnualized: number | null;
  latestPercentile: number | null;
  series: FundingPrint[];
  premiumAsReported: string | null;
  samples: number;
  windowStartMs: number;
  formula: string;
}

export interface VelocityView {
  ok: boolean;
  error?: string;
  source: string;
  timeMs: number | null;
  symbol: string | null;
  fundingRate: string | null;
  oraclePriceTwap: string | null;
  hourlyFraction: number | null;
  annualized: number | null;
  averageAnnualized: number | null;
  latestPercentile: number | null;
  series: FundingPrint[];
  formula: string;
}

export interface CoingeckoRow {
  market: string;
  symbol: string;
  contractType: string;
  fundingRateAsReported: number | null;
  index: number | null;
  price: string | null;
  openInterest: number | null;
  volume24h: number | null;
  spread: number | null;
  oiPercentileCrossSection: number | null;
}

export interface CoingeckoView {
  ok: boolean;
  error?: string;
  source: string;
  rows: CoingeckoRow[];
  formula: string;
}

export interface SpotView {
  ok: boolean;
  usd: number | null;
  error?: string;
  source: string;
}

export interface FundingPayload {
  ok: boolean;
  error?: string;
  asset: Asset;
  fetchedAt: string;
  hyperliquid: HyperliquidView;
  velocity: VelocityView;
  coingecko: CoingeckoView;
  spot: SpotView;
}

export interface JupiterRouteHop {
  label: string;
  percent: number | null;
}

export interface JupiterOrderPayload {
  ok: boolean;
  error?: string;
  asset?: Asset;
  side?: "buy" | "sell";
  inputMint?: string;
  outputMint?: string;
  inAmount?: string;
  outAmount?: string;
  inDisplay?: string | null;
  outDisplay?: string | null;
  priceImpactPct?: string | null;
  router?: string | null;
  requestId?: string | null;
  transaction?: string | null;
  errorCode?: string | number | null;
  errorMessage?: string | null;
  route?: JupiterRouteHop[];
}

export interface JupiterExecutePayload {
  ok: boolean;
  error?: string;
  status?: string | null;
  signature?: string | null;
  code?: number | null;
  totalInputAmount?: string | null;
  totalOutputAmount?: string | null;
}
