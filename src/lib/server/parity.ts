import type { Asset } from "../assets";
import type { ChainRow, ExpiryChoice, ParityPayload, TermPoint } from "../types";
import { asNumber } from "../parse";
import {
  MS_PER_HOUR,
  buildSide,
  indexFromPrints,
  selectExpiry,
  synthetic,
  usableQuote,
  usableSize,
  yearFractionAct36525,
  type StrikeQuote,
} from "../parity";
import { summarizeBook, tenorDays } from "../read";

const INSTRUMENTS_URL = "https://api.derive.xyz/v3/public/get_all_instruments";
const TICKERS_URL = "https://api.derive.xyz/v3/public/get_tickers";

interface RawInstrument {
  instrument_name?: unknown;
  is_active?: unknown;
  option_details?: { expiry?: unknown } | null;
}

interface RawTicker {
  a?: unknown;
  A?: unknown;
  b?: unknown;
  B?: unknown;
  I?: unknown;
  M?: unknown;
  option_pricing?: { i?: unknown; f?: unknown } | null;
}

async function deriveCall(url: string, params: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(params),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Derive HTTP ${response.status} from ${url}`);
  const payload: unknown = await response.json();
  if (payload && typeof payload === "object" && "error" in payload && payload.error) {
    const message =
      typeof payload.error === "object" && payload.error && "message" in payload.error
        ? String(payload.error.message)
        : "Derive request failed";
    throw new Error(message);
  }
  return payload;
}

async function fetchInstruments(asset: Asset): Promise<RawInstrument[]> {
  const all: RawInstrument[] = [];
  let page = 1;
  let numPages = 1;
  do {
    const payload = await deriveCall(INSTRUMENTS_URL, {
      instrument_type: "option",
      currency: asset,
      expired: false,
      page,
      page_size: 1000,
    });
    const result = payload && typeof payload === "object" && "result" in payload ? payload.result : null;
    const instruments =
      result && typeof result === "object" && "instruments" in result && Array.isArray(result.instruments)
        ? (result.instruments as RawInstrument[])
        : null;
    if (!instruments) throw new Error("Derive instruments payload missing result.instruments");
    all.push(...instruments);
    const pagination =
      result && typeof result === "object" && "pagination" in result && result.pagination && typeof result.pagination === "object"
        ? result.pagination
        : null;
    numPages = pagination && "num_pages" in pagination && typeof pagination.num_pages === "number" ? pagination.num_pages : 1;
    page += 1;
    if (page > 50) throw new Error("Derive instrument pagination exceeded 50 pages");
  } while (page <= numPages);
  return all;
}

function expiryChoices(instruments: RawInstrument[]): ExpiryChoice[] {
  const byDate = new Map<string, ExpiryChoice>();
  for (const instrument of instruments) {
    if (instrument.is_active !== true || typeof instrument.instrument_name !== "string") continue;
    const date = instrument.instrument_name.split("-")[1] ?? "";
    if (!/^\d{8}$/.test(date)) continue;
    const expiryRaw = asNumber(instrument.option_details?.expiry);
    if (expiryRaw == null) continue;
    const expiryMs = expiryRaw > 1e12 ? expiryRaw : expiryRaw * 1000;
    const existing = byDate.get(date);
    if (!existing) {
      byDate.set(date, { date, expiryMs, instrumentCount: 1 });
      continue;
    }
    if (existing.expiryMs !== expiryMs) {
      throw new Error(`Derive listed two expiry timestamps for ${date}`);
    }
    existing.instrumentCount += 1;
  }
  return [...byDate.values()].sort((a, b) => a.expiryMs - b.expiryMs);
}

function emptySides(spot: number | null, yearFraction: number | null) {
  return {
    long: buildSide([], "long", spot, yearFraction),
    short: buildSide([], "short", spot, yearFraction),
    mid: buildSide([], "mid", spot, yearFraction),
  };
}

function failed(asset: Asset, error: string, expiries: ExpiryChoice[] = []): ParityPayload {
  const now = Date.now();
  return {
    ok: false,
    error,
    asset,
    fetchedAt: new Date(now).toISOString(),
    asOfMs: now,
    index: null,
    indexDistinct: 0,
    indexLabel: "Derive index I missing",
    selectedExpiry: null,
    expiryMs: null,
    yearFraction: null,
    yearFractionReason: null,
    expiries,
    chain: [],
    term: [],
    sides: emptySides(null, null),
    sources: { instruments: `POST ${INSTRUMENTS_URL}`, tickers: `POST ${TICKERS_URL}` },
  };
}

async function fetchTickers(asset: Asset, date: string): Promise<Record<string, RawTicker>> {
  const payload = await deriveCall(TICKERS_URL, {
    instrument_type: "option",
    currency: asset,
    expiry_date: Number(date),
  });
  const result = payload && typeof payload === "object" && "result" in payload ? payload.result : null;
  const tickers =
    result && typeof result === "object" && "tickers" in result && result.tickers && typeof result.tickers === "object"
      ? (result.tickers as Record<string, RawTicker>)
      : null;
  if (!tickers) throw new Error("Derive tickers payload missing result.tickers");
  return tickers;
}

function emptyRow(strike: number): ChainRow {
  return {
    strike,
    callBid: null,
    callAsk: null,
    callBidSize: null,
    callAskSize: null,
    putBid: null,
    putAsk: null,
    putBidSize: null,
    putAskSize: null,
    longSynthetic: null,
    shortSynthetic: null,
    midSynthetic: null,
    callMark: null,
    putMark: null,
    callIv: null,
    venueForward: null,
  };
}

function chainFromTickers(tickers: Record<string, RawTicker>, asset: Asset, date: string): {
  chain: ChainRow[];
  index: number | null;
  distinct: number;
  indexLabel: string;
} {
  const grouped = new Map<number, ChainRow>();
  const indexPrints: number[] = [];
  for (const [name, ticker] of Object.entries(tickers)) {
    const match = name.match(/^(SOL|ETH|BTC)-(\d{8})-(\d+(?:\.\d+)?)-([CP])$/);
    if (!match || match[1] !== asset || match[2] !== date) continue;
    const strike = Number(match[3]);
    const row = grouped.get(strike) ?? emptyRow(strike);
    const bid = usableQuote(ticker.b, ticker.B);
    const ask = usableQuote(ticker.a, ticker.A);
    const mark = asNumber(ticker.M);
    const iv = asNumber(ticker.option_pricing?.i);
    const venueForward = asNumber(ticker.option_pricing?.f);
    const index = asNumber(ticker.I);
    if (index != null) indexPrints.push(index);
    if (match[4] === "C") {
      row.callBid = bid;
      row.callBidSize = bid == null ? null : usableSize(ticker.B);
      row.callAsk = ask;
      row.callAskSize = ask == null ? null : usableSize(ticker.A);
      row.callMark = mark;
      row.callIv = iv;
      if (venueForward != null && venueForward > 0) row.venueForward = venueForward;
    } else {
      row.putBid = bid;
      row.putBidSize = bid == null ? null : usableSize(ticker.B);
      row.putAsk = ask;
      row.putAskSize = ask == null ? null : usableSize(ticker.A);
      row.putMark = mark;
      if (row.venueForward == null && venueForward != null && venueForward > 0) row.venueForward = venueForward;
    }
    grouped.set(strike, row);
  }

  const chain = [...grouped.values()].sort((a, b) => a.strike - b.strike);
  const quotes: StrikeQuote[] = chain.map((entry) => ({
    strike: entry.strike,
    call: { bid: entry.callBid, ask: entry.callAsk },
    put: { bid: entry.putBid, ask: entry.putAsk },
  }));
  for (const entry of chain) {
    const quote = quotes.find((item) => item.strike === entry.strike);
    if (!quote) continue;
    entry.longSynthetic = synthetic(quote, "long");
    entry.shortSynthetic = synthetic(quote, "short");
    entry.midSynthetic = synthetic(quote, "mid");
  }
  const { index, distinct } = indexFromPrints(indexPrints);
  const indexLabel =
    index == null ? "Derive index I missing" : distinct <= 1 ? "Derive ticker I" : `median of ${distinct} distinct Derive ticker I prints`;
  return { chain, index, distinct, indexLabel };
}

function nearbyExpiries(
  expiries: ExpiryChoice[],
  selected: { date: string; expiryMs: number },
  now: number,
): ExpiryChoice[] {
  return expiries
    .filter((item) => item.date !== selected.date && item.expiryMs - now >= MS_PER_HOUR)
    .sort((a, b) => Math.abs(a.expiryMs - selected.expiryMs) - Math.abs(b.expiryMs - selected.expiryMs) || a.expiryMs - b.expiryMs)
    .slice(0, 4);
}

async function termPoint(asset: Asset, expiry: ExpiryChoice, now: number): Promise<TermPoint> {
  const time = yearFractionAct36525(expiry.expiryMs, now);
  try {
    const tickers = await fetchTickers(asset, expiry.date);
    const built = chainFromTickers(tickers, asset, expiry.date);
    const summary = summarizeBook(built.chain, built.index, time.yearFraction);
    return {
      date: expiry.date,
      expiryMs: expiry.expiryMs,
      days: summary.days,
      index: built.index,
      side: summary.side,
      strike: summary.strike,
      executablePercent: summary.executablePercent,
      quotedCoins: summary.quotedCoins,
    };
  } catch (error) {
    return {
      date: expiry.date,
      expiryMs: expiry.expiryMs,
      days: tenorDays(time.yearFraction),
      index: null,
      side: null,
      strike: null,
      executablePercent: null,
      quotedCoins: null,
      error: error instanceof Error ? error.message : "Derive request failed",
    };
  }
}

export async function loadParity(asset: Asset, requestedExpiry: string | null): Promise<ParityPayload> {
  const now = Date.now();
  try {
    if (requestedExpiry && !/^\d{8}$/.test(requestedExpiry)) {
      return failed(asset, "expiry must be YYYYMMDD");
    }
    const instruments = await fetchInstruments(asset);
    const expiries = expiryChoices(instruments);
    let selected = selectExpiry(expiries, now, requestedExpiry);
    if (!selected) {
      const reason = requestedExpiry
        ? `Derive has no live ${asset} expiry ${requestedExpiry}`
        : `Derive returned no future ${asset} option expiry`;
      return failed(asset, reason, expiries);
    }

    const loadBook = async (expiry: { date: string; expiryMs: number }) => {
      const tickers = await fetchTickers(asset, expiry.date);
      const built = chainFromTickers(tickers, asset, expiry.date);
      const time = yearFractionAct36525(expiry.expiryMs, now);
      const summary = summarizeBook(built.chain, built.index, time.yearFraction);
      return { built, time, summary };
    };

    let book = await loadBook(selected);
    if (!requestedExpiry && !(book.summary.executablePercent != null && book.summary.executablePercent > 0)) {
      const later = expiries.filter((expiry) => expiry.date !== selected?.date && expiry.expiryMs - now >= MS_PER_HOUR);
      const points = await Promise.all(later.map((expiry) => termPoint(asset, expiry, now)));
      const better = points
        .filter((point) => point.executablePercent != null && point.executablePercent > 0)
        .sort((left, right) => left.expiryMs - right.expiryMs)[0];
      const next = better ? expiries.find((expiry) => expiry.date === better.date) : undefined;
      if (next) {
        selected = next;
        book = await loadBook(next);
      }
    }

    const { built, time } = book;
    const quotes: StrikeQuote[] = built.chain.map((entry) => ({
      strike: entry.strike,
      call: { bid: entry.callBid, ask: entry.callAsk },
      put: { bid: entry.putBid, ask: entry.putAsk },
    }));
    const term = await Promise.all(nearbyExpiries(expiries, selected, now).map((expiry) => termPoint(asset, expiry, now)));

    return {
      ok: true,
      asset,
      fetchedAt: new Date(now).toISOString(),
      asOfMs: now,
      index: built.index,
      indexDistinct: built.distinct,
      indexLabel: built.indexLabel,
      selectedExpiry: selected.date,
      expiryMs: selected.expiryMs,
      yearFraction: time.yearFraction,
      yearFractionReason: time.reason,
      expiries,
      chain: built.chain,
      term,
      sides: {
        long: buildSide(quotes, "long", built.index, time.yearFraction),
        short: buildSide(quotes, "short", built.index, time.yearFraction),
        mid: buildSide(quotes, "mid", built.index, time.yearFraction),
      },
      sources: { instruments: `POST ${INSTRUMENTS_URL}`, tickers: `POST ${TICKERS_URL}` },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Derive request failed";
    return failed(asset, message);
  }
}
