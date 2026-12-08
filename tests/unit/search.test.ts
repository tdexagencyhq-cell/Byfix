import { describe, expect, test } from "vitest";
import { addTagTo, classifyQuery } from "@/domain/search";

describe("classifyQuery", () => {
  test("classifies inputs", () => {
    expect(classifyQuery("356938035643809")).toEqual({ kind: "imei", value: "356938035643809" });
    expect(classifyQuery("r-2612-0003")).toEqual({ kind: "ticket", value: "R-2612-0003" });
    expect(classifyQuery("012-345 6789")).toEqual({ kind: "phone", value: "60123456789", exact: true });
    expect(classifyQuery("0123")).toEqual({ kind: "phone", value: "0123", exact: false });
    expect(classifyQuery("Ali")).toEqual({ kind: "name", value: "Ali" });
    expect(classifyQuery("A").kind).toBe("empty");
    expect(classifyQuery("  ").kind).toBe("empty");
  });
});

describe("addTagTo", () => {
  test("trims, dedupes case-insensitively, caps", () => {
    expect(addTagTo(["VIP"], "  korporat ")).toEqual({ ok: true, tags: ["VIP", "korporat"] });
    expect(addTagTo(["VIP"], "vip").ok).toBe(false);
    expect(addTagTo([], "x".repeat(31)).ok).toBe(false);
    expect(addTagTo([], "   ").ok).toBe(false);
    expect(addTagTo(Array.from({ length: 10 }, (_, i) => `t${i}`), "baru").ok).toBe(false);
  });
});
