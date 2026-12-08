/**
 * Formatting helpers for arjunactyl (Tema Nusantara).
 * Default currency format for IDR: "Rp1.250.000" (no trailing decimals, no space).
 * Default date format: "7 Des 2026" in WIB (Asia/Jakarta).
 */

export function formatCurrency(amountCents: number, currency = "IDR", locale = "id-ID"): string {
  const code = (currency || "IDR").toUpperCase();
  const value = amountCents / 100;

  if (code === "IDR") {
    const sign = value < 0 ? "-" : "";
    const formatted = new Intl.NumberFormat("id-ID", {
      maximumFractionDigits: 0,
    }).format(Math.round(Math.abs(value)));
    return `${sign}Rp${formatted}`;
  }

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${code} ${value.toFixed(2)}`;
  }
}

export function formatDateWib(date: Date | string, includeTime = false): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";

  if (includeTime) {
    const parts = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(d);
    return `${parts} WIB`;
  }

  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
}
