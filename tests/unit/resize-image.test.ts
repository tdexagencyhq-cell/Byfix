import { describe, expect, test } from "vitest";
import { targetSize } from "@/lib/resize-image";
import { isValidImei } from "@/domain/imei";

describe("targetSize", () => {
  test("resize keeps ratio", () => {
    expect(targetSize(4032, 3024, 1600)).toEqual({ w: 1600, h: 1200 });
    expect(targetSize(800, 600, 1600)).toEqual({ w: 800, h: 600 });
    expect(targetSize(3024, 4032, 1600)).toEqual({ w: 1200, h: 1600 });
  });
});

describe("isValidImei", () => {
  test("imei luhn", () => {
    expect(isValidImei("490154203237518")).toBe(true);
    expect(isValidImei("490154203237519")).toBe(false);
  });
  test("rejects wrong length / non digits", () => {
    expect(isValidImei("49015420323751")).toBe(false);
    expect(isValidImei("49015420323751a")).toBe(false);
    expect(isValidImei("")).toBe(false);
  });
});
