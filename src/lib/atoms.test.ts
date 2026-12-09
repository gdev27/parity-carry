import { describe, expect, it } from "vitest";
import { decimalToAtoms, formatAtoms } from "./atoms";

describe("atom conversion", () => {
  it("converts a human amount into integer atoms and back", () => {
    expect(decimalToAtoms("1.25", 6)).toBe("1250000");
    expect(formatAtoms("1250000", 6)).toBe("1.25");
  });

  it("rejects extra precision and a zero amount", () => {
    expect(decimalToAtoms("1.0000001", 6)).toBeNull();
    expect(decimalToAtoms("0", 6)).toBeNull();
    expect(decimalToAtoms("0.00", 9)).toBeNull();
  });
});
