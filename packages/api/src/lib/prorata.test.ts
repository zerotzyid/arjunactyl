import { describe, expect, it } from "bun:test";
import { calculateProrataChange } from "./prorata";

describe("Prorata Upgrade/Downgrade Calculator", () => {
  it("computes half-period upgrade net payable accurately", () => {
    const start = new Date("2026-12-01T00:00:00.000Z");
    const end = new Date("2026-12-31T00:00:00.000Z");
    const mid = new Date("2026-12-16T00:00:00.000Z");

    const res = calculateProrataChange({
      currentPriceCents: 20_000_00, // Rp20.000
      targetPriceCents: 50_000_00,  // Rp50.000
      periodStart: start,
      periodEnd: end,
      now: mid,
    });

    expect(res.totalDays).toBe(30);
    expect(res.remainingDays).toBe(15);
    expect(res.creditCents).toBe(10_000_00);
    expect(res.newPeriodChargeCents).toBe(25_000_00);
    expect(res.netPayableCents).toBe(15_000_00);
    expect(res.isUpgrade).toBe(true);
  });

  it("computes negative net payable (credit refund) on downgrade", () => {
    const start = new Date("2026-12-01T00:00:00.000Z");
    const end = new Date("2026-12-31T00:00:00.000Z");
    const mid = new Date("2026-12-16T00:00:00.000Z");

    const res = calculateProrataChange({
      currentPriceCents: 50_000_00,
      targetPriceCents: 20_000_00,
      periodStart: start,
      periodEnd: end,
      now: mid,
    });

    expect(res.netPayableCents).toBe(-15_000_00);
    expect(res.isUpgrade).toBe(false);
  });
});
