export function fmt(value: number | null | undefined, digits = 4): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function fmtWhen(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  return new Date(ms).toISOString().replace(".000Z", "Z");
}

export function expiryLabel(date: string): string {
  const words = expiryWords(date);
  if (words === "this expiry") return date;
  const year = date.slice(0, 4);
  if (year === String(new Date().getUTCFullYear())) return words.replace(/, \d{4}$/, "");
  return words;
}

export function expiryWords(date: string | null | undefined): string {
  if (!date || !/^\d{8}$/.test(date)) return "this expiry";
  const value = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8))));
  return value.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function money(value: number | null | undefined, digits?: number): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const places = digits ?? (Math.abs(value) < 100 ? 2 : 0);
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: places,
    minimumFractionDigits: places,
  });
}

export function pct(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const text = (value * 100).toLocaleString("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
  return `${text}%`;
}

export function daysLabel(days: number | null | undefined): string {
  if (days == null || !Number.isFinite(days)) return "—";
  if (days >= 1) {
    const rounded = Math.round(days);
    return `${rounded} ${rounded === 1 ? "day" : "days"}`;
  }
  const hours = Math.max(1, Math.round(days * 24));
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

export function coins(value: number | null | undefined, digits?: number): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const places = digits ?? (Math.abs(value) >= 100 ? 1 : Math.abs(value) >= 1 ? 2 : 4);
  return value.toLocaleString("en-US", { maximumFractionDigits: places });
}

export function plainAmount(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return "";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits, useGrouping: false });
}

export function parseAmount(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value.replace(/[$,\s]/g, ""));
  if (!Number.isFinite(parsed) || !(parsed > 0)) return null;
  return parsed;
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
