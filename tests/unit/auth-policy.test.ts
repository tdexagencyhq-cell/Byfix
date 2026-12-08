import { describe, it, expect } from "vitest";
import { createLoginLimiter } from "@/server/login-limiter";
import { isSessionExpired, IDLE_MS } from "@/server/session-policy";
import { navItemsFor, firstNavHref } from "@/lib/nav";

describe("login limiter", () => {
  it("blocks after 5 failures within 15 minutes", () => {
    const now = 0;
    const l = createLoginLimiter(() => now);
    for (let i = 0; i < 5; i++) {
      expect(l.isBlocked("siti")).toBe(false);
      l.recordFailure("siti");
    }
    expect(l.isBlocked("siti")).toBe(true);
    expect(l.isBlocked("lain")).toBe(false);
  });
  it("is case-insensitive on username", () => {
    const l = createLoginLimiter(() => 0);
    for (let i = 0; i < 5; i++) l.recordFailure("Siti");
    expect(l.isBlocked("siti")).toBe(true);
  });
  it("forgets failures older than 15 minutes", () => {
    let now = 0;
    const l = createLoginLimiter(() => now);
    for (let i = 0; i < 5; i++) l.recordFailure("siti");
    now = 15 * 60_000 + 1;
    expect(l.isBlocked("siti")).toBe(false);
  });
  it("reset clears failures", () => {
    const l = createLoginLimiter(() => 0);
    for (let i = 0; i < 4; i++) l.recordFailure("siti");
    l.reset("siti");
    l.recordFailure("siti");
    expect(l.isBlocked("siti")).toBe(false);
  });
});

describe("session idle policy", () => {
  it("expires after 30 minutes idle", () => {
    expect(IDLE_MS).toBe(30 * 60_000);
    expect(isSessionExpired(0, IDLE_MS)).toBe(false);
    expect(isSessionExpired(0, IDLE_MS + 1)).toBe(true);
  });
});

describe("nav", () => {
  it("hides items by role", () => {
    const labels = navItemsFor(["SOCIAL_ADMIN"]).map((n) => n.label);
    expect(labels).toEqual(["Pelanggan", "Inbox"]);
    expect(navItemsFor(["OWNER"]).map((n) => n.label)).toEqual([
      "Papan Tiket", "Kaunter", "Pelanggan", "Inbox", "Harga", "Staf",
    ]);
  });
  it("first nav href", () => {
    expect(firstNavHref(["COUNTER"])).toBe("/kaunter");
    expect(firstNavHref(["OWNER"])).toBe("/papan");
  });
});
