import type { ParityPayload } from "@/lib/types";
import { coins, fmt, Num } from "./format";

function tradable(left: number | null, right: number | null, leftPrice: number | null, rightPrice: number | null): number | null {
  if (left == null || right == null || leftPrice == null || rightPrice == null) return null;
  if (!(left > 0) || !(right > 0) || !(leftPrice > 0) || !(rightPrice > 0)) return null;
  return Math.min(left, right);
}

export default function Book({ parity, strike }: { parity: ParityPayload | null; strike: number | null }) {
  if (!parity?.ok) return null;
  const mid = parity.sides.mid;
  const between =
    mid.crossLowerStrike != null && mid.crossUpperStrike != null
      ? mid.crossLowerStrike === mid.crossUpperStrike
        ? `The fair forward is at ${fmt(mid.crossLowerStrike, 4)}.`
        : `The fair forward sits between ${fmt(mid.crossLowerStrike, 4)} and ${fmt(mid.crossUpperStrike, 4)}.`
      : "The fair forward uses the strike nearest the index.";
  const ticket = strike == null ? "" : ` The ticket uses the listed strike ${fmt(strike, 4)}.`;

  return (
    <details className="book">
      <summary>Option book</summary>
      <p className="note">
        {between}
        {ticket} A bid or ask is shown only when Derive price and size are both positive.
      </p>
      <div className="ladder-wrap">
        <table className="ladder">
          <thead>
            <tr>
              <th>Strike</th>
              <th>Call bid</th>
              <th>Call ask</th>
              <th>Put bid</th>
              <th>Put ask</th>
              <th>Cost to buy</th>
              <th>Proceeds from selling</th>
              <th>Size to buy</th>
              <th>Size to sell</th>
            </tr>
          </thead>
          <tbody>
            {parity.chain.map((row) => {
              const bracket =
                row.strike === mid.crossLowerStrike || row.strike === mid.crossUpperStrike;
              const chosen = row.strike === strike;
              return (
                <tr key={row.strike} className={chosen ? "chosen" : bracket ? "bracket" : ""}>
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
                  <td className="num">{coins(tradable(row.callAskSize, row.putBidSize, row.callAsk, row.putBid))}</td>
                  <td className="num">{coins(tradable(row.callBidSize, row.putAskSize, row.callBid, row.putAsk))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
