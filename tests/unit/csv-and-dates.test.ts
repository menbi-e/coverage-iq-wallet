import { expect, test } from "vitest";
import { toCsv } from "@/lib/csv";
import { dubaiDayStart } from "@/lib/dates";
import { filterRange, readFilters } from "@/lib/transactions";

test("text that Excel would run as a formula is made harmless", () => {
  for (const bad of ["=1+1", "+1+1", "-1+1", "@SUM(A1)", "\t=1", "  =1", "\r=1", "＝1"])
    expect(toCsv([[bad]])).toBe(`\uFEFF"'${bad}"\r\n`);
});

test("numbers, quotes, commas and new lines survive", () => {
  expect(toCsv([["-500.00", 'a "b", c', "x\ny"]])).toBe('\uFEFF"-500.00","a ""b"", c","x\ny"\r\n');
});

test("days start at midnight in Dubai", () => {
  expect(dubaiDayStart("2026-12-23")).toBe("2026-12-22T20:00:00.000Z");
  expect(dubaiDayStart("2026-12-31", 1)).toBe("2026-12-31T20:00:00.000Z");
  expect(dubaiDayStart("2026-02-31")).toBeNull();
  expect(dubaiDayStart("23/12/2026")).toBeNull();
});

test("filters ignore anything invalid and include both days", () => {
  expect(readFilters({ type: "toString", from: "x", to: ["2026-01-01"] })).toEqual({});
  const filters = readFilters({ type: "topup", from: "2026-01-01", to: "2026-01-01" });
  expect(filterRange(filters)).toEqual({
    fromTime: "2025-12-31T20:00:00.000Z",
    beforeTime: "2026-01-01T20:00:00.000Z",
  });
});
