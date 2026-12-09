const BASE = "https://api.derive.xyz/v3";

export type DeriveInstrument = {
  instrument_name: string;
  option_details?: {
    expiry: number;
    strike: string;
    option_type: "C" | "P";
  };
};

export type DeriveTicker = {
  a: string | null;
  b: string | null;
  I: string | null;
  M: string | null;
};

async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Derive ${res.status}`);
  const json = (await res.json()) as { result: T; error?: { message?: string } };
  if (json.error) throw new Error(json.error.message ?? "Derive error");
  return json.result;
}

export async function listOptions(currency: string) {
  const result = await post<{ instruments: DeriveInstrument[] }>("/public/get_all_instruments", {
    instrument_type: "option",
    currency,
    expired: false,
    page: 1,
    page_size: 1000,
  });
  return result.instruments ?? [];
}

export async function optionTickers(currency: string, expiryYyyymmdd: number) {
  const result = await post<{ tickers: Record<string, DeriveTicker> }>("/public/get_tickers", {
    instrument_type: "option",
    currency,
    expiry_date: expiryYyyymmdd,
  });
  return result.tickers ?? {};
}

export function toYyyymmdd(unix: number) {
  const d = new Date(unix * 1000);
  return Number(
    `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`,
  );
}
