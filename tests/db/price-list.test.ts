import { test, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/server/db";
import { importPriceCsv, lookupPrices, listBrands, listModels } from "@/server/price-list";
import { marginSen } from "@/domain/price";
import { resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const map = { brand: "Jenama", model: "Model", repairType: "Repair", price: "Harga" };

test("parses RM formats", async () => {
  // Deviation from brief: "RM 1,250.00" is quoted, as it must be in a real CSV.
  const r = await importPriceCsv(
    'Jenama,Model,Repair,Harga\nApple,iPhone 13,Tukar skrin,"RM 1,250.00"\nApple,iPhone 13,Bateri,180',
    map,
  );
  expect(r.created).toBe(2);
  expect((await lookupPrices("Apple", "iPhone 13")).find((p) => p.repairType === "Tukar skrin")!.priceSen).toBe(125000);
});

test("re-import updates not duplicates (no grade)", async () => {
  const csv = "Jenama,Model,Repair,Harga\nApple,iPhone 13,Bateri,180";
  await importPriceCsv(csv, map);
  const r = await importPriceCsv("﻿Jenama,Model,Repair,Harga\r\nApple,iPhone 13,Bateri,200\r\n", map);
  expect(r.updated).toBe(1);
  expect(r.created).toBe(0);
  const items = await lookupPrices("Apple", "iPhone 13");
  expect(items).toHaveLength(1);
  expect(items[0].priceSen).toBe(20000);
});

test("same repair, two grades, default warranties", async () => {
  await importPriceCsv(
    "Jenama,Model,Repair,Gred,Harga,Kos\nApple,iPhone 13,Tukar skrin,OLED,650,420\nApple,iPhone 13,Tukar skrin,INCELL,250,120",
    { ...map, grade: "Gred", cost: "Kos" },
  );
  const items = await lookupPrices("Apple", "iPhone 13");
  expect(items.map((i) => [i.grade, i.warrantyMonths])).toEqual(expect.arrayContaining([["OLED", 3], ["INCELL", 1]]));
  expect(marginSen(items.find((i) => i.grade === "OLED")!)).toBe(23000);
});

test("bad price reported with row number; good rows still import", async () => {
  const r = await importPriceCsv("Jenama,Model,Repair,Harga\nApple,X,Y,abc\nApple,X,Z,-5\nApple,X,W,10.555\nApple,X,OK,10", map);
  expect(r.errors).toEqual([
    { row: 2, message: "Harga tidak sah: abc" },
    { row: 3, message: "Harga tidak sah: -5" },
    { row: 4, message: "Harga tidak sah: 10.555" },
  ]);
  expect(r.created).toBe(1);
});

test("bad cost and explicit warranty", async () => {
  const m = { ...map, cost: "Kos", warrantyMonths: "Jaminan" };
  const r = await importPriceCsv("Jenama,Model,Repair,Harga,Kos,Jaminan\nA,B,C,10,x,\nA,B,D,10,5,6", m);
  expect(r.errors).toEqual([{ row: 2, message: "Kos tidak sah: x" }]);
  expect((await lookupPrices("A", "B"))[0].warrantyMonths).toBe(6);
});

test("brands and models", async () => {
  await importPriceCsv("Jenama,Model,Repair,Harga\nApple,iPhone 13,A,1\nApple,iPhone 12,A,1\nSamsung,S21,A,1", map);
  expect(await listBrands()).toEqual(["Apple", "Samsung"]);
  expect(await listModels("Apple")).toEqual(["iPhone 12", "iPhone 13"]);
});
