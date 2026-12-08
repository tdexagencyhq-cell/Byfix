import { test, expect } from "vitest";
import { parsePriceSen, parseCsv, marginSen, canSeeCost, defaultWarranty } from "@/domain/price";

test("parsePriceSen", () => {
  expect(parsePriceSen("250")).toBe(25000);
  expect(parsePriceSen("250.00")).toBe(25000);
  expect(parsePriceSen("RM250")).toBe(25000);
  expect(parsePriceSen(" RM 1,250.00 ")).toBe(125000);
  expect(parsePriceSen("9.5")).toBe(950);
  for (const bad of ["", "abc", "-5", "1.234", "RM"]) expect(parsePriceSen(bad)).toBeNull();
});

test("parseCsv handles quotes, BOM, CRLF", () => {
  expect(parseCsv('﻿a,b\r\n"x,1","he said ""hi"""\r\n\r\n')).toEqual([["a", "b"], ["x,1", 'he said "hi"']]);
});

test("margin, cost visibility, default warranty", () => {
  expect(marginSen({ priceSen: 100, costSen: null })).toBeNull();
  expect(marginSen({ priceSen: 100, costSen: 40 })).toBe(60);
  expect(canSeeCost(["MANAGER"])).toBe(true);
  expect(canSeeCost(["OWNER"])).toBe(true);
  expect(canSeeCost(["COUNTER", "TECHNICIAN"])).toBe(false);
  expect(defaultWarranty("OLED")).toBe(3);
  expect(defaultWarranty("INCELL")).toBe(1);
  expect(defaultWarranty(null)).toBe(3);
});
