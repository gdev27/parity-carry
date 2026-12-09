import { carryMinusFunding } from "@/lib/parity";
import type { FundingPayload, ParityPayload } from "@/lib/types";
import { Num } from "./format";

export default function SpreadPanel({
  parity,
  funding,
}: {
  parity: ParityPayload | null;
  funding: FundingPayload | null;
}) {
  const hl = funding?.hyperliquid.ok ? funding.hyperliquid.annualized : null;
  const velocity = funding?.velocity.ok ? funding.velocity.annualized : null;
  const rows: Array<[string, number | null]> = parity?.ok
    ? [
        ["Long cross", parity.sides.long.crossRates.continuous],
        ["Short cross", parity.sides.short.crossRates.continuous],
        ["Mid cross", parity.sides.mid.crossRates.continuous],
      ]
    : [];

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Carry versus funding</h2>
          <p className="source">Spread = parity continuous rate − venue annualized funding.</p>
        </div>
      </div>
      {!parity?.ok && <p className="wait">Parity rates are required before a spread can be shown.</p>}
      {parity?.ok && (
        <>
          <table className="ladder">
            <thead>
              <tr>
                <th>Carry</th>
                <th>r continuous</th>
                <th>Minus HL</th>
                <th>Minus Velocity</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, carry]) => (
                <tr key={label}>
                  <th>{label}</th>
                  <td>
                    <Num value={carry} pct digits={2} />
                  </td>
                  <td>
                    <Num value={carryMinusFunding(carry, hl)} pct digits={2} />
                  </td>
                  <td>
                    <Num value={carryMinusFunding(carry, velocity)} pct digits={2} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="fine">
            Parity r uses ACT/365.25. Hyperliquid and Velocity annualize an hourly fraction by × 24 × 365. CoinGecko
            funding stays as reported and is not subtracted. A blank cell means that input was missing.
          </p>
        </>
      )}
    </section>
  );
}
