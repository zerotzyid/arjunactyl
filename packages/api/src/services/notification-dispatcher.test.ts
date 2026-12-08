import { describe, expect, it } from "bun:test";
import { isQuietHoursWib, normalizeIndoPhone } from "./notification-dispatcher";

describe("Notification Dispatcher Helpers", () => {
  it("normalizes Indonesian WhatsApp phone numbers to 628xxx", () => {
    expect(normalizeIndoPhone("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeIndoPhone("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizeIndoPhone("81234567890")).toBe("6281234567890");
  });

  it("evaluates WIB quiet hours wrapping midnight accurately", () => {
    // 23:30 WIB = 16:30 UTC
    const nightWib = new Date("2026-12-07T16:30:00.000Z");
    expect(isQuietHoursWib("22:00", "06:00", nightWib)).toBe(true);

    // 14:00 WIB = 07:00 UTC
    const afternoonWib = new Date("2026-12-07T07:00:00.000Z");
    expect(isQuietHoursWib("22:00", "06:00", afternoonWib)).toBe(false);
  });
});
