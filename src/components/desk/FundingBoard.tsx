import type { FundingPayload } from "@/lib/types";
import { fmtWhen, Num } from "./format";

export default function FundingBoard({ funding }: { funding: FundingPayload | null }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Funding</h2>
          <p className="source">Latest print only. History is not filled in when a venue is empty.</p>
        </div>
      </div>
      {!funding && <p className="wait">Waiting for funding venues.</p>}
      {funding && !funding.ok && <p className="warn">{funding.error}</p>}
      {funding?.ok && (
        <>
          <div className="fund-grid">
            <article>
              <h3>Hyperliquid</h3>
              <p className="source">{funding.hyperliquid.source}</p>
              {funding.hyperliquid.ok ? (
                <dl>
                  <div>
                    <dt>Hourly fraction</dt>
                    <dd>
                      <Num value={funding.hyperliquid.fundingRateHourly} digits={10} />
                    </dd>
                  </div>
                  <div>
                    <dt>Annualized ×24×365</dt>
                    <dd>
                      <Num value={funding.hyperliquid.annualized} pct digits={3} />
                    </dd>
                  </div>
                  <div>
                    <dt>Premium as reported</dt>
                    <dd className="num">{funding.hyperliquid.premiumAsReported ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>Print</dt>
                    <dd className="quiet">
                      {fmtWhen(funding.hyperliquid.timeMs)} · {funding.hyperliquid.samples} in 24h
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="warn">{funding.hyperliquid.error}</p>
              )}
              <p className="fine">{funding.hyperliquid.formula}</p>
            </article>
            <article>
              <h3>Velocity</h3>
              <p className="source">{funding.velocity.source}</p>
              {funding.velocity.ok ? (
                <dl>
                  <div>
                    <dt>fundingRate</dt>
                    <dd className="num">{funding.velocity.fundingRate}</dd>
                  </div>
                  <div>
                    <dt>oraclePriceTwap</dt>
                    <dd className="num">{funding.velocity.oraclePriceTwap}</dd>
                  </div>
                  <div>
                    <dt>Hourly fraction</dt>
                    <dd>
                      <Num value={funding.velocity.hourlyFraction} digits={10} />
                    </dd>
                  </div>
                  <div>
                    <dt>Annualized ×24×365</dt>
                    <dd>
                      <Num value={funding.velocity.annualized} pct digits={3} />
                    </dd>
                  </div>
                  <div>
                    <dt>Print</dt>
                    <dd className="quiet">
                      {funding.velocity.symbol ?? "perp"} · {fmtWhen(funding.velocity.timeMs)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="warn">{funding.velocity.error}</p>
              )}
              <p className="fine">{funding.velocity.formula}</p>
            </article>
          </div>
          <article className="cg-block">
            <h3>CoinGecko perpetuals</h3>
            <p className="source">{funding.coingecko.source}</p>
            {funding.coingecko.ok ? (
              funding.coingecko.rows.length === 0 ? (
                <p className="warn">CoinGecko returned no perpetual rows for this index id.</p>
              ) : (
                <div className="ladder-wrap">
                  <table className="ladder">
                    <thead>
                      <tr>
                        <th>Market</th>
                        <th>Symbol</th>
                        <th>Funding as reported</th>
                        <th>OI</th>
                        <th>OI %ile</th>
                        <th>Vol 24h</th>
                        <th>Spread</th>
                      </tr>
                    </thead>
                    <tbody>
                      {funding.coingecko.rows.map((row) => (
                        <tr key={`${row.market}-${row.symbol}`}>
                          <td>{row.market}</td>
                          <td className="num">{row.symbol}</td>
                          <td>
                            <Num value={row.fundingRateAsReported} digits={8} />
                          </td>
                          <td className="num">
                            {row.openInterest != null ? row.openInterest.toLocaleString() : "—"}
                          </td>
                          <td>
                            <Num value={row.oiPercentileCrossSection} pct digits={0} />
                          </td>
                          <td className="num">
                            {row.volume24h != null ? row.volume24h.toLocaleString() : "—"}
                          </td>
                          <td>
                            <Num value={row.spread} digits={6} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              <p className="warn">{funding.coingecko.error}</p>
            )}
            <p className="fine">{funding.coingecko.formula}</p>
          </article>
        </>
      )}
    </section>
  );
}
