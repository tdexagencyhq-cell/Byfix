import { afterEach, describe, expect, it } from "vitest";
import { tvTokenValid } from "@/server/tv";

const LONG = "a".repeat(24);
const original = process.env.TV_TOKEN;
afterEach(() => {
  if (original === undefined) delete process.env.TV_TOKEN;
  else process.env.TV_TOKEN = original;
});

describe("tvTokenValid", () => {
  it("accepts the exact token when it is at least 24 characters", () => {
    process.env.TV_TOKEN = LONG;
    expect(tvTokenValid(LONG)).toBe(true);
    process.env.TV_TOKEN = "b".repeat(64);
    expect(tvTokenValid("b".repeat(64))).toBe(true);
  });
  it("rejects a wrong, empty or non-string token", () => {
    process.env.TV_TOKEN = LONG;
    expect(tvTokenValid("a".repeat(23) + "x")).toBe(false);
    expect(tvTokenValid("")).toBe(false);
    expect(tvTokenValid(undefined)).toBe(false);
    expect(tvTokenValid(["a"])).toBe(false);
  });
  it("fails closed when TV_TOKEN is unset or empty", () => {
    delete process.env.TV_TOKEN;
    expect(tvTokenValid("anything")).toBe(false);
    process.env.TV_TOKEN = "";
    expect(tvTokenValid("")).toBe(false);
  });
  it("fails closed when TV_TOKEN is shorter than 24 characters, even for the matching value", () => {
    const short = "s".repeat(23);
    process.env.TV_TOKEN = short;
    expect(tvTokenValid(short)).toBe(false);
  });
});
