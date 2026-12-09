import { test, expect } from "vitest";
import { assertProductionConfig, missingProductionConfig } from "@/server/config";

test("GOOGLE_REVIEW_URL is mandatory in production (R20)", () => {
  expect(missingProductionConfig({})).toEqual(["GOOGLE_REVIEW_URL"]);
  expect(missingProductionConfig({ GOOGLE_REVIEW_URL: "  " })).toEqual(["GOOGLE_REVIEW_URL"]);
  expect(missingProductionConfig({ GOOGLE_REVIEW_URL: "https://g.page/r/x/review" })).toEqual([]);
  expect(() => assertProductionConfig({ NODE_ENV: "production", GOOGLE_REVIEW_URL: "" })).toThrow(/GOOGLE_REVIEW_URL/);
  expect(() => assertProductionConfig({ NODE_ENV: "production", GOOGLE_REVIEW_URL: "https://g.page/r/x/review" })).not.toThrow();
  expect(() => assertProductionConfig({ NODE_ENV: "development" })).not.toThrow();
});
