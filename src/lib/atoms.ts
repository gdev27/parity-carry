export function decimalToAtoms(input: string, decimals: number): string | null {
  const text = input.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > decimals) return null;
  const joined = `${whole}${fraction.padEnd(decimals, "0")}`.replace(/^0+/, "");
  return joined === "" ? null : joined;
}

export function formatAtoms(atoms: string, decimals: number): string | null {
  if (!/^\d+$/.test(atoms)) return null;
  const padded = atoms.padStart(decimals + 1, "0");
  const whole = padded.slice(0, padded.length - decimals).replace(/^0+/, "") || "0";
  const fraction = padded.slice(padded.length - decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}
