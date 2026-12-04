import { describe, expect, it } from "vitest";

import {
  buildHistoryCsv,
  csvCell,
  historyWindowLabel,
  isValidHistoryRange,
  matchingHistoryPreset,
  presetHistoryRange,
  summarizeHistory,
  type PostedHistoryRow,
  type SalesHistoryRow,
} from "./store-history";

describe("history date ranges and presets", () => {
  const today = "2026-12-04";

  it("accepts a single day or up to 31 days ending today or earlier", () => {
    expect(isValidHistoryRange({ since: today, until: today }, today)).toBe(true);
    expect(isValidHistoryRange({ since: "2026-11-04", until: today }, today)).toBe(true);
    expect(isValidHistoryRange({ since: "2026-11-03", until: today }, today)).toBe(false);
    expect(isValidHistoryRange({ since: today, until: "2026-12-05" }, today)).toBe(false);
    expect(isValidHistoryRange({ since: "2026-12-04", until: "2026-12-03" }, today)).toBe(false);
  });

  it("maps presets to inclusive Vietnam ranges and recognizes them back", () => {
    expect(presetHistoryRange("today", today)).toEqual({
      since: "2026-12-04",
      until: "2026-12-04",
    });
    expect(presetHistoryRange("yesterday", today)).toEqual({
      since: "2026-12-03",
      until: "2026-12-03",
    });
    expect(presetHistoryRange("week", today)).toEqual({ since: "2026-11-28", until: "2026-12-04" });
    expect(presetHistoryRange("month", today)).toEqual({
      since: "2026-11-05",
      until: "2026-12-04",
    });

    expect(matchingHistoryPreset({ since: "2026-11-28", until: "2026-12-04" }, today)).toBe("week");
    expect(
      matchingHistoryPreset({ since: "2026-12-01", until: "2026-12-03" }, today),
    ).toBeUndefined();
  });
});

describe("a post's pickup window in the history", () => {
  const vietnam = { timeZone: "Asia/Ho_Chi_Minh" } as const;
  const format = {
    time: (at: Date) =>
      new Intl.DateTimeFormat("vi-VN", {
        ...vietnam,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(at),
    day: (at: Date) =>
      new Intl.DateTimeFormat("en-GB", { ...vietnam, day: "2-digit", month: "2-digit" }).format(at),
  };

  it("shows the hours alone when collected the day it was posted", () => {
    const row = {
      createdAt: "2026-12-04T02:00:00Z",
      windowStart: "2026-12-04T10:00:00Z",
      windowEnd: "2026-12-04T12:00:00Z",
    };
    expect(historyWindowLabel(row, format)).toBe("17:00–19:00");
  });

  it("names the pickup day when it is not the day the post was made", () => {
    // Posted at 23:22 on 4 December in Vietnam, collected from midnight on the 5th.
    const row = {
      createdAt: "2026-12-04T16:22:00Z",
      windowStart: "2026-12-04T17:00:00Z",
      windowEnd: "2026-12-04T18:00:00Z",
    };
    expect(historyWindowLabel(row, format)).toBe("05/12 00:00–01:00");
  });

  it("names both days when the window crosses midnight", () => {
    const row = {
      createdAt: "2026-12-04T15:00:00Z",
      windowStart: "2026-12-04T16:22:00Z",
      windowEnd: "2026-12-04T17:22:00Z",
    };
    expect(historyWindowLabel(row, format)).toBe("04/12 23:22 – 05/12 00:22");
  });
});

describe("history summary and CSV export", () => {
  const posts: PostedHistoryRow[] = [
    {
      id: "off-1",
      createdAt: "2026-12-04T09:00:00Z",
      windowStart: "2026-12-04T10:00:00Z",
      windowEnd: "2026-12-04T12:00:00Z",
      name: "Bánh mì bơ tỏi",
      units: 5,
      unitsSold: 3,
      unitsLeft: 2,
      unit: "túi",
      originalPriceVnd: 100_000,
      priceVnd: 50_000,
      status: "on_sale",
    },
  ];

  const sales: SalesHistoryRow[] = [
    {
      key: "ord-1-off-1",
      orderNumber: "SB-10001",
      collectedAt: "2026-12-04T10:30:00Z",
      name: "Bánh mì bơ tỏi",
      units: 2,
      unit: "túi",
      originalPriceVnd: 100_000,
      priceVnd: 50_000,
      originalTotalVnd: 200_000,
      saleTotalVnd: 100_000,
    },
    {
      key: "ord-1-off-2",
      orderNumber: "SB-10001",
      collectedAt: "2026-12-04T10:30:00Z",
      name: "=SUM(A1:A2)",
      units: 1,
      unit: "hộp",
      originalPriceVnd: 60_000,
      priceVnd: 30_000,
      originalTotalVnd: 60_000,
      saleTotalVnd: 30_000,
    },
  ];

  it("counts distinct collected orders and totals units, revenue and list value", () => {
    expect(summarizeHistory(posts, sales)).toEqual({
      postCount: 1,
      unitsPosted: 5,
      orderCount: 1,
      unitsSold: 3,
      revenueVnd: 130_000,
      listValueVnd: 260_000,
    });
  });

  it("neutralizes spreadsheet formulas and keeps numbers unquoted", () => {
    expect(csvCell(57_000)).toBe("57000");
    expect(csvCell('Bánh "nóng"')).toBe('"Bánh ""nóng"""');
    expect(csvCell("=SUM(A1:A2)")).toBe(`"'=SUM(A1:A2)"`);
    expect(csvCell(" +1+1")).toBe(`"' +1+1"`);
    expect(csvCell("-cmd")).toBe(`"'-cmd"`);
    expect(csvCell("@note")).toBe(`"'@note"`);
  });

  it("builds CSV rows for both posted dishes and collected sales without double-counting totals", () => {
    const csv = buildHistoryCsv(
      { posts, sales },
      {
        headings: [
          "Loại",
          "Mã đơn",
          "Ngày giờ",
          "Khung nhận",
          "Món",
          "Số lượng",
          "Đã bán",
          "Còn lại",
          "Đơn vị",
          "Giá niêm yết (đ)",
          "Giá bán (đ)",
          "Tổng giá niêm yết (đ)",
          "Thành tiền (đ)",
          "Trạng thái",
        ],
        postsSection: "Món đã đăng",
        salesSection: "Món đã giao",
        collectedStatus: "Đã giao",
        statusOf: () => "Đang bán",
        formatDateTime: (iso) => iso.slice(0, 16),
        formatWindow: () => "17:00–19:00",
      },
    );
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe(
      '"Món đã đăng","","2026-12-04T09:00","17:00–19:00","Bánh mì bơ tỏi",5,3,2,"túi",100000,50000,"","","Đang bán"',
    );
    expect(lines[2]).toBe(
      '"Món đã giao","SB-10001","2026-12-04T10:30","","Bánh mì bơ tỏi",2,"","","túi",100000,50000,200000,100000,"Đã giao"',
    );
    expect(lines[3]).toContain(`"'=SUM(A1:A2)"`);
  });
});
