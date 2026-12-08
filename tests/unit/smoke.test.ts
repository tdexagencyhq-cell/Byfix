import { describe, it, expect } from "vitest";
import { colors } from "@/lib/theme";
import { cn } from "@/lib/cn";

describe("tema Byfix", () => {
  it("warna jenama tepat", () => {
    expect(colors.red).toBe("#E30613");
    expect(colors.black).toBe("#0A0A0A");
    expect(colors.white).toBe("#FFFFFF");
    expect(colors.card).toBe("#141414");
    expect(colors.raised).toBe("#1C1C1C");
    expect(colors.border).toBe("#2A2A2A");
    expect(colors.muted).toBe("#A3A3A3");
  });

  it("cn menggabungkan kelas dan membuang nilai palsu", () => {
    expect(cn("a", false, undefined, "b")).toBe("a b");
  });
});
