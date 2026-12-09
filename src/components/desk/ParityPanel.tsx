import type { ParityPayload } from "@/lib/types";
import { expiryLabel, fmt, fmtWhen, Num } from "./format";

function SideCard({
  title,
  side,
}: {
  title: string;
  side: ParityPayload["sides"]["mid"];
}) {
  return (
    <article className="side-card">
      <header>
        <h3>{title}</h3>
        <p>{side.syntheticLabel}</p>
      </header>
      <dl>
        <div>
          <dt>Cross F</dt>
          <dd>
            <Num value={side.crossForward} digits={4} />
          </dd>
        </div>
        <div>
          <dt>Bracket</dt>
          <dd className="quiet">
            {side.crossLowerStrike == null
              ? "no sign change"
              : `${fmt(side.crossLowerStrike, 4)} → ${fmt(side.crossUpperStrike, 4)}`}
          </dd>
        </div>
        <div>
          <dt>F = K + (C − P)</dt>
          <dd>
            <Num value={side.formulaForward} digits={4} />
          </dd>
        </div>
        <div>
          <dt>Nearest K</dt>
          <dd className="quiet">
            {side.nearestStrike == null ? "—" : fmt(side.nearestStrike, 4)}
            {side.nearestRule ? ` · ${side.nearestRule}` : ""}
          </dd>
        </div>
      </dl>
      <table className="rate-mini">
        <thead>
          <tr>
            <th></th>
            <th>ln(F/S) / T</th>
            <th>(F − S) / (S · T)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Cross</th>
            <td>
              <Num value={side.crossRates.continuous} pct digits={2} />
            </td>
            <td>
              <Num value={side.crossRates.simple} pct digits={2} />
            </td>
          </tr>
          <tr>
            <th>K+(C−P)</th>
            <td>
              <Num value={side.formulaRates.continuous} pct digits={2} />
            </td>
            <td>
              <Num value={side.formulaRates.simple} pct digits={2} />
            </td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}

export default function ParityPanel({
  parity,
  expiry,
  onExpiry,
}: {
  parity: ParityPayload | null;
  expiry: string | null;
  onExpiry: (date: string) => void;
}) {
  return (
    <section className="panel parity-panel">
      <div className="panel-head">
        <div>
          <h2>Put-call parity</h2>
          <p className="source">{parity?.sources.tickers ?? "POST https://api.derive.xyz/v3/public/get_tickers"}</p>
        </div>
        <label className="expiry-pick">
          Expiry
          <select
            value={expiry ?? parity?.selectedExpiry ?? ""}
            onChange={(event) => onExpiry(event.target.value)}
            disabled={!parity || parity.expiries.length === 0}
          >
            {(parity?.expiries ?? []).map((item) => (
              <option key={item.date} value={item.date}>
                {expiryLabel(item.date)} · {item.instrumentCount} listed
              </option>
            ))}
          </select>
        </label>
      </div>

      {!parity && <p className="wait">Waiting for Derive.</p>}
      {parity && !parity.ok && <p className="warn">{parity.error}</p>}
      {parity?.ok && (
        <>
          <div className="stat-row">
            <div>
              <span>{parity.indexLabel}</span>
              <strong className="num">{fmt(parity.index, 4)}</strong>
            </div>
            <div>
              <span>Expiry</span>
              <strong className="num">{fmtWhen(parity.expiryMs)}</strong>
            </div>
            <div>
              <span>T ACT/365.25</span>
              <strong className="num">
                {parity.yearFraction == null ? "—" : `${fmt(parity.yearFraction * 365.25, 3)}d`}
              </strong>
            </div>
            <div>
              <span>Server clock</span>
              <strong className="num">{fmtWhen(parity.asOfMs)}</strong>
            </div>
          </div>
          {parity.yearFractionReason && <p className="warn">{parity.yearFractionReason}. Rates are omitted.</p>}
          <div className="side-grid">
            <SideCard title="Long" side={parity.sides.long} />
            <SideCard title="Short" side={parity.sides.short} />
            <SideCard title="Mid" side={parity.sides.mid} />
          </div>
          <div className="ladder-wrap">
            <table className="ladder">
              <thead>
                <tr>
                  <th>Strike</th>
                  <th className="bid">Call bid</th>
                  <th className="ask">Call ask</th>
                  <th className="bid">Put bid</th>
                  <th className="ask">Put ask</th>
                  <th>Long</th>
                  <th>Short</th>
                  <th>Mid</th>
                  <th>i</th>
                  <th>venue f</th>
                </tr>
              </thead>
              <tbody>
                {parity.chain.map((row) => {
                  const longBracket =
                    row.strike === parity.sides.long.crossLowerStrike || row.strike === parity.sides.long.crossUpperStrike;
                  const nearest = row.strike === parity.sides.mid.nearestStrike;
                  return (
                    <tr key={row.strike} className={longBracket ? "bracket" : nearest ? "nearest" : ""}>
                      <td className="num">{fmt(row.strike, 4)}</td>
                      <td className="num">{fmt(row.callBid, 4)}</td>
                      <td className="num">{fmt(row.callAsk, 4)}</td>
                      <td className="num">{fmt(row.putBid, 4)}</td>
                      <td className="num">{fmt(row.putAsk, 4)}</td>
                      <td>
                        <Num value={row.longSynthetic} />
                      </td>
                      <td>
                        <Num value={row.shortSynthetic} />
                      </td>
                      <td>
                        <Num value={row.midSynthetic} />
                      </td>
                      <td className="num">{fmt(row.callIv, 4)}</td>
                      <td className="num">{fmt(row.venueForward, 4)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="fine">
            A bid or ask is shown only when Derive price and size are both positive. Cross F is the interpolated strike
            where that side&apos;s synthetic changes sign. F = K + (C − P) is marked at the strike nearest the index.
            option_pricing.i and option_pricing.f are as reported. Highlighted rows are the long cross bracket.
          </p>
        </>
      )}
    </section>
  );
}
