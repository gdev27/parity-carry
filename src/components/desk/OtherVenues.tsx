import type { CoingeckoView } from "@/lib/types";
import { Num } from "./format";

export default function OtherVenues({ view }: { view: CoingeckoView | null }) {
  return (
    <details className="venues-block">
      <summary>Other funding prints</summary>
      <p className="note">Each row is that venue’s own print. It is not a yearly rate, and it is not subtracted.</p>
      {!view && <div className="skel line" />}
      {view && !view.ok && <p className="warn">{view.error}</p>}
      {view?.ok && view.rows.length === 0 && <p className="note">No perpetual rows for this index.</p>}
      {view?.ok && view.rows.length > 0 && (
        <div className="ladder-wrap">
          <table className="ladder">
            <thead>
              <tr>
                <th>Market</th>
                <th>Symbol</th>
                <th>Funding as reported</th>
                <th>Open interest</th>
              </tr>
            </thead>
            <tbody>
              {[...view.rows]
                .sort((left, right) => (right.openInterest ?? -1) - (left.openInterest ?? -1) || left.market.localeCompare(right.market))
                .map((row) => (
                <tr key={`${row.market}-${row.symbol}`}>
                  <td>{row.market}</td>
                  <td className="num">{row.symbol}</td>
                  <td>
                    <Num value={row.fundingRateAsReported} digits={8} />
                  </td>
                  <td className="num">{row.openInterest != null ? row.openInterest.toLocaleString() : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
