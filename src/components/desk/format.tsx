export function fmt(value: number | null | undefined, digits = 4): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function fmtWhen(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  return new Date(ms).toISOString().replace(".000Z", "Z");
}

export function expiryLabel(date: string): string {
  if (!/^\d{8}$/.test(date)) return date;
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
}

export function Num({
  value,
  digits = 4,
  pct = false,
}: {
  value: number | null | undefined;
  digits?: number;
  pct?: boolean;
}) {
  if (value == null || !Number.isFinite(value)) return <span className="num miss">—</span>;
  const shown = pct ? value * 100 : value;
  const tone = value > 0 ? "pos" : value < 0 ? "neg" : "";
  const text = shown.toLocaleString("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: pct ? Math.min(2, digits) : 0,
  });
  return <span className={`num ${tone}`}>{pct ? `${text}%` : text}</span>;
}
