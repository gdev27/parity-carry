import type { Asset } from "@/lib/assets";
import { gapLargerThanLock, indexGapDollars, readMemoText, summarizePrints } from "@/lib/crowd";
import { expiryDollars, summarizeBook, type ReadResult, type VenueId } from "@/lib/read";
import type { FundingPayload, ParityPayload, TermPoint } from "@/lib/types";
import { advantageText, breakevenLine, markWord, tenorNote, venueName, verdictLine } from "./copy";
import { coins, daysLabel, expiryWords, money, pct } from "./format";
import RecordRead from "./RecordRead";
import Sparkline from "./Sparkline";

const SCENARIO_LABEL = {
  latest: "Latest hour",
  average: "24h average",
  zero: "Funding at zero",
} as const;

export default function Readout({
  asset,
  parity,
  funding,
  read,
  notional,
  onExpiry,
}: {
  asset: Asset;
  parity: ParityPayload | null;
  funding: FundingPayload | null;
  read: ReadResult | null;
  notional: number;
  onExpiry: (date: string) => void;
}) {
  if (!parity || !read) {
    return (
      <section className="decision" aria-hidden="true">
        <div className="skel line" />
        <div className="skel line wide" />
        <div className="skel block" />
      </section>
    );
  }
  if (!parity.ok) {
    return (
      <section className="decision">
        <p className="warn">{parity.error ?? "Derive did not return an option book."}</p>
      </section>
    );
  }

  const when = expiryWords(parity.selectedExpiry);
  const fairYearly =
    read.midGapFraction != null && read.tenorDays != null && read.tenorDays > 0
      ? read.midGapFraction / (read.tenorDays / 365.25)
      : null;
  const mark = markWord(read);
  const gap = read.midGapFraction;
  const gapClass = gap == null || Math.abs(gap) < 1e-8 ? "" : gap > 0 ? "up" : "down";
  const gapText =
    gap == null ? "—" : `${gap > 0 ? "+" : gap < 0 ? "−" : ""}${pct(Math.abs(gap))}`;
  const dollars =
    read.midDollarsOnNotional == null ? "—" : money(Math.abs(read.midDollarsOnNotional));
  const locked =
    read.lockedFraction != null && read.lockedFraction > 0 ? money(read.lockedDollars) : "$0.00";
  const cards = termCards(parity);
  const best = largestLock(cards, notional);
  const hasLock = read.lockedFraction != null && read.lockedFraction > 0 && read.projections.length > 0;
  const breakeven = breakevenLine(read);
  const shortNote = read.direction === "flat" ? null : tenorNote(read);
  const forward = parity.sides.mid.crossForward ?? parity.sides.mid.formulaForward;
  const crowd = funding?.coingecko.ok ? summarizePrints(funding.coingecko.rows) : null;
  const leaderText = crowd?.leader
    ? `${crowd.leader.market} leads open interest, funding ${reported(crowd.leader.fundingRateAsReported)} as reported`
    : null;
  const crowdLine =
    crowd && crowd.count > 0
      ? `CoinGecko lists ${crowd.count} perpetual prints, ${crowd.positive} with positive funding. ${
          leaderText ?? "No open interest was reported."
        }. That print is not a yearly rate and is not subtracted from the lock.`
      : null;
  const gapDollars = indexGapDollars(parity.index, funding?.spot.ok ? funding.spot.usd : null, notional);
  const spotGap =
    gapLargerThanLock(gapDollars, read.lockedDollars) && gapDollars != null
      ? `CoinGecko spot and the Derive index disagree by ${money(gapDollars)} on this size, more than the option lock.`
      : null;
  const risks = riskLines(asset, parity, funding, read, spotGap != null);

  return (
    <>
      <section className="decision" aria-live="polite">
        <div className="decision-top">
          <p className="kicker">
            {asset}
            {" · "}
            {when}
            {read.tenorDays != null ? ` · ${daysLabel(read.tenorDays)}` : ""}
          </p>
          <span className={`mark-word ${mark.tone}`}>{mark.word}</span>
        </div>
        <div className="gap">
          <p className={`gap-pct ${gapClass}`}>{gapText}</p>
          <div>
            <p className="gap-money">{dollars}</p>
            <p className="gap-caption">
              {read.notionalValid ? `on ${money(notional)} before the spread` : "set a size in dollars"}
            </p>
          </div>
        </div>
        <p className="verdict">{verdictLine(asset, read)}</p>
        {crowdLine && <p className="note">{crowdLine} Data provided by CoinGecko.</p>}
        {spotGap && <p className="note">{spotGap}</p>}
        {risks.length > 0 && (
          <ul className="note">
            {risks.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        <RecordRead
          text={readMemoText({
            asset,
            expiry: parity.selectedExpiry,
            forward,
            lockedDollars: read.lockedDollars,
            hyperliquidAverage: funding?.hyperliquid.ok ? funding.hyperliquid.averageAnnualized : null,
            velocityAverage: funding?.velocity.ok ? funding.velocity.averageAnnualized : null,
            leader: crowd?.leader?.market ?? null,
            at: parity.fetchedAt,
          })}
        />
        {breakeven && <p className="note">{breakeven}</p>}
        {shortNote && <p className="note">{shortNote}</p>}
        <dl className="facts">
          <div>
            <dt>Spot</dt>
            <dd>{money(parity.index, 2)}</dd>
          </div>
          <div>
            <dt>Forward</dt>
            <dd>{money(forward, 2)}</dd>
          </div>
          <div>
            <dt>After spread</dt>
            <dd>{locked}</dd>
          </div>
          <div>
            <dt>Book</dt>
            <dd>{read.coinsTradable != null ? `${coins(read.coinsTradable)} ${asset}` : "None"}</dd>
          </div>
          <div>
            <dt>Yearly</dt>
            <dd>{read.direction === "flat" || read.shortTenor ? "—" : pct(fairYearly)}</dd>
          </div>
          <div>
            <dt>{venueName(read.venueId)}</dt>
            <dd>{pct(read.comparisonFunding)}</dd>
          </div>
        </dl>
        <details className="math">
          <summary>Method</summary>
          <p className="note">
            Fair forward is where the mid of call minus put changes sign. Cash gap is (forward − spot) / spot. Dollars
            use your size, capped by the book. Yearly rates use an ACT/365.25 year. Hyperliquid fundingRate is hourly;
            Velocity divides fundingRate by oraclePriceTwap. Both are multiplied by 24 × 365. The funding comparison
            uses the 24h average. {parity.indexLabel}.
          </p>
        </details>
      </section>

      {cards.length > 0 && (
        <div className="rail" role="listbox" aria-label="Nearby expiries">
          {cards.map((card) => {
            const selected = card.date === parity.selectedExpiry;
            const dollarsOnCard = expiryDollars(card.index, card.quotedCoins, card.executablePercent, notional);
            const largest = best != null && best.date === card.date && dollarsOnCard != null && dollarsOnCard > 0;
            return (
              <button
                key={card.date}
                type="button"
                role="option"
                aria-selected={selected}
                className={selected ? (largest ? "on best" : "on") : largest ? "best" : ""}
                onClick={() => onExpiry(card.date)}
              >
                <span>{shortDate(card.date)}</span>
                <strong>{card.error ? "Down" : lockText(card, dollarsOnCard)}</strong>
                <em>
                  {shortDays(card.days)}
                  {card.quotedCoins != null ? ` · ${coins(card.quotedCoins)}` : ""}
                </em>
              </button>
            );
          })}
        </div>
      )}

      {hasLock ? (
        <div className="split">
          <section className="block">
            <div className="section-label">
              <h2>If funding holds</h2>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Assumption</th>
                  <th>Rate</th>
                  <th>Perp</th>
                  <th>Versus lock</th>
                </tr>
              </thead>
              <tbody>
                {read.projections.map((row) => {
                  const used =
                    (row.key === "average" && read.comparisonSource !== "latest") ||
                    (row.key === "latest" && read.comparisonSource === "latest");
                  return (
                    <tr key={row.key} className={used ? "used" : ""}>
                      <td>{SCENARIO_LABEL[row.key]}</td>
                      <td className="num">{pct(row.fundingAnnualized)}</td>
                      <td className="num">{perpCash(row.fundingDollars)}</td>
                      <td className="num">{advantageText(row.advantageDollars)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          <FundingBlock funding={funding} read={read} />
        </div>
      ) : (
        <FundingBlock funding={funding} read={read} />
      )}
    </>
  );
}

function FundingBlock({ funding, read }: { funding: FundingPayload | null; read: ReadResult }) {
  return (
    <section className="block">
      <div className="section-label">
        <h2>Funding, last day</h2>
      </div>
      {funding && !funding.ok && <p className="warn">{funding.error}</p>}
      <div className="venues">
        <VenueCard id="hyperliquid" funding={funding} read={read} />
        <VenueCard id="velocity" funding={funding} read={read} />
      </div>
    </section>
  );
}

function perpCash(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value > 0) return `${money(value)} earned`;
  if (value < 0) return `${money(Math.abs(value))} paid`;
  return "$0.00";
}

function lockText(card: TermPoint, dollars: number | null): string {
  if (card.error) return "Down";
  if (card.executablePercent == null || dollars == null) return "No size";
  if (card.executablePercent <= 0) return "Spread";
  return money(dollars);
}

function shortDate(date: string): string {
  return expiryWords(date).replace(/, \d{4}$/, "");
}

function shortDays(days: number | null): string {
  if (days == null) return "—";
  if (days >= 1) return `${Math.round(days)}d`;
  return `${Math.max(1, Math.round(days * 24))}h`;
}

function termCards(parity: ParityPayload): TermPoint[] {
  if (!parity.ok || !parity.selectedExpiry || parity.expiryMs == null) return parity.term ?? [];
  const summary = summarizeBook(parity.chain, parity.index, parity.yearFraction);
  const selected: TermPoint = {
    date: parity.selectedExpiry,
    expiryMs: parity.expiryMs,
    days: summary.days,
    index: parity.index,
    side: summary.side,
    strike: summary.strike,
    executablePercent: summary.executablePercent,
    quotedCoins: summary.quotedCoins,
  };
  return [selected, ...(parity.term ?? [])].sort((a, b) => a.expiryMs - b.expiryMs);
}

function largestLock(cards: TermPoint[], notional: number): TermPoint | null {
  let best: { card: TermPoint; dollars: number } | null = null;
  for (const card of cards) {
    const dollars = expiryDollars(card.index, card.quotedCoins, card.executablePercent, notional);
    if (dollars == null || dollars <= 0) continue;
    if (!best || dollars > best.dollars) best = { card, dollars };
  }
  return best?.card ?? null;
}

function reported(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "unreported";
  return value.toLocaleString("en-US", { maximumSignificantDigits: 6 });
}

function riskLines(
  asset: Asset,
  parity: Extract<ParityPayload, { ok: true }> | ParityPayload,
  funding: FundingPayload | null,
  read: ReadResult,
  spotDisagrees: boolean,
): string[] {
  if (!parity.ok) return [];
  const lines: string[] = [];
  const age = quoteAge(parity.fetchedAt);
  if (age) lines.push(`Derive quote ${age}.`);
  if (read.bookCapsSize) lines.push("The book caps the ticket below the size you asked for.");
  if (signFlip(funding?.hyperliquid)) lines.push("Hyperliquid's latest hour and its 24-hour average disagree in sign. Funding can flip.");
  if (signFlip(funding?.velocity)) lines.push("Velocity's latest hour and its 24-hour average disagree in sign. Funding can flip.");
  if (asset !== "SOL") lines.push(`${asset} on Solana is a wrapper and can trade away from the Derive index.`);
  if (spotDisagrees) lines.push("The CoinGecko spot gap is larger than the option lock.");
  return lines;
}

function signFlip(view: { ok: boolean; annualized: number | null; averageAnnualized: number | null } | undefined): boolean {
  if (!view?.ok || view.annualized == null || view.averageAnnualized == null) return false;
  if (view.annualized === 0 || view.averageAnnualized === 0) return false;
  return Math.sign(view.annualized) !== Math.sign(view.averageAnnualized);
}

function quoteAge(iso: string): string | null {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return null;
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes === 1) return "1 minute ago";
  return `${minutes} minutes ago`;
}

function VenueCard({
  id,
  funding,
  read,
}: {
  id: VenueId;
  funding: FundingPayload | null;
  read: ReadResult;
}) {
  const view = funding?.ok ? funding[id] : null;
  const score = read.venues.find((item) => item.id === id);
  const recommended = Boolean(score?.recommended);
  return (
    <article>
      <p className="venue-name">
        {venueName(id)}
        {recommended ? " · used" : ""}
      </p>
      {!view || !view.ok ? (
        <p className="warn">{view && "error" in view ? view.error : "No print"}</p>
      ) : (
        <>
          <p className="venue-figure">{pct(view.averageAnnualized ?? view.annualized)}</p>
          <p className="quiet">
            {view.averageAnnualized != null ? "24h average" : "Latest"}
            {" · latest "}
            {pct(view.annualized)}
            {view.latestPercentile != null ? ` · ${pct(view.latestPercentile, 0)} of the day` : ""}
          </p>
          <Sparkline points={view.series} />
          {score?.advantage != null && read.lockedFraction != null && read.lockedFraction > 0 && (
            <p className="quiet">On this book {advantageText(score.advantage)}</p>
          )}
        </>
      )}
    </article>
  );
}
