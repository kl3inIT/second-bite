import type { OfferBody } from "@/lib/api/generated";

import { shiftDay, vietnamDay } from "./store-day";

export const MAX_HISTORY_DAYS = 31;

export type HistoryRange = { since: string; until: string };

export const historyPresets = ["today", "yesterday", "week", "month"] as const;
export type HistoryPreset = (typeof historyPresets)[number];

export type PostedHistoryRow = {
  id: string;
  createdAt: string;
  windowStart: string;
  windowEnd: string;
  name: string;
  units: number;
  unitsSold: number;
  unitsLeft: number;
  unit: string;
  originalPriceVnd: number;
  priceVnd: number;
  status: OfferBody["status"];
};

export type SalesHistoryRow = {
  key: string;
  orderNumber: string;
  collectedAt: string;
  name: string;
  units: number;
  unit: string;
  originalPriceVnd: number;
  priceVnd: number;
  originalTotalVnd: number;
  saleTotalVnd: number;
};

export type HistorySummary = {
  postCount: number;
  unitsPosted: number;
  orderCount: number;
  unitsSold: number;
  revenueVnd: number;
  listValueVnd: number;
};

export type StoreHistoryReport = {
  posts: PostedHistoryRow[];
  sales: SalesHistoryRow[];
  summary: HistorySummary;
};

/** Whether a Vietnam date range is in order, ends today or earlier, and spans at most 31 days. */
export function isValidHistoryRange(range: HistoryRange, today: string): boolean {
  return (
    range.since <= range.until &&
    range.until <= today &&
    range.until <= shiftDay(range.since, MAX_HISTORY_DAYS - 1)
  );
}

/** One-tap ranges relative to Vietnam's today: today, yesterday, last 7 days, last 30 days. */
export function presetHistoryRange(preset: HistoryPreset, today: string): HistoryRange {
  if (preset === "today") return { since: today, until: today };
  if (preset === "yesterday") {
    const yesterday = shiftDay(today, -1);
    return { since: yesterday, until: yesterday };
  }
  return { since: shiftDay(today, preset === "week" ? -6 : -29), until: today };
}

/** Which preset matches the current range, if any. */
export function matchingHistoryPreset(
  range: HistoryRange,
  today: string,
): HistoryPreset | undefined {
  return historyPresets.find((preset) => {
    const candidate = presetHistoryRange(preset, today);
    return candidate.since === range.since && candidate.until === range.until;
  });
}

/** Totals across the filtered posting and collected sales rows. */
export function summarizeHistory(
  posts: readonly PostedHistoryRow[],
  sales: readonly SalesHistoryRow[],
): HistorySummary {
  const orders = new Set<string>();
  let unitsSold = 0;
  let revenueVnd = 0;
  let listValueVnd = 0;
  for (const row of sales) {
    orders.add(row.orderNumber);
    unitsSold += row.units;
    revenueVnd += row.saleTotalVnd;
    listValueVnd += row.originalTotalVnd;
  }
  return {
    postCount: posts.length,
    unitsPosted: posts.reduce((total, row) => total + row.units, 0),
    orderCount: orders.size,
    unitsSold,
    revenueVnd,
    listValueVnd,
  };
}

/**
 * A post's pickup window as a seller reads it: the hours alone when it is collected the day it was posted, with the
 * pickup day when that is another day, and with both days when it crosses midnight, so a window posted at 23:00 for
 * the next morning is not read as that evening's.
 */
export function historyWindowLabel(
  row: Pick<PostedHistoryRow, "createdAt" | "windowStart" | "windowEnd">,
  format: { time: (at: Date) => string; day: (at: Date) => string },
): string {
  const start = new Date(row.windowStart);
  const end = new Date(row.windowEnd);
  const startDay = vietnamDay.format(start);
  if (vietnamDay.format(end) !== startDay) {
    return `${format.day(start)} ${format.time(start)} – ${format.day(end)} ${format.time(end)}`;
  }
  const hours = `${format.time(start)}–${format.time(end)}`;
  return vietnamDay.format(new Date(row.createdAt)) === startDay
    ? hours
    : `${format.day(start)} ${hours}`;
}

/** Neutralizes spreadsheet formula prefixes and quotes every text cell for RFC 4180 CSV. */
export function csvCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  const text = /^(?:[\t\r\n]|\s*[=+@-])/.test(value) ? `'${value}` : value;
  return `"${text.replaceAll('"', '""')}"`;
}

export type HistoryCsvLabels = {
  headings: readonly string[];
  postsSection: string;
  salesSection: string;
  collectedStatus: string;
  statusOf: (status: OfferBody["status"]) => string;
  formatDateTime: (iso: string) => string;
  formatWindow: (row: PostedHistoryRow) => string;
};

/** Builds a UTF-8 CSV (without BOM) containing both posting history and collected sales without customer PII. */
export function buildHistoryCsv(
  report: Pick<StoreHistoryReport, "posts" | "sales">,
  labels: HistoryCsvLabels,
): string {
  const postLines: Array<Array<string | number>> = report.posts.map((row) => [
    labels.postsSection,
    "",
    labels.formatDateTime(row.createdAt),
    labels.formatWindow(row),
    row.name,
    row.units,
    row.unitsSold,
    row.unitsLeft,
    row.unit,
    row.originalPriceVnd,
    row.priceVnd,
    "",
    "",
    labels.statusOf(row.status),
  ]);
  const saleLines: Array<Array<string | number>> = report.sales.map((row) => [
    labels.salesSection,
    row.orderNumber,
    labels.formatDateTime(row.collectedAt),
    "",
    row.name,
    row.units,
    "",
    "",
    row.unit,
    row.originalPriceVnd,
    row.priceVnd,
    row.originalTotalVnd,
    row.saleTotalVnd,
    labels.collectedStatus,
  ]);
  return [labels.headings, ...postLines, ...saleLines]
    .map((line) => line.map(csvCell).join(","))
    .join("\r\n");
}
