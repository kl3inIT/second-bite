"use client";

import { DownloadIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQueryStates } from "nuqs";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DayRange } from "@/features/admin/day-range";
import { formatPrice } from "@/features/offers/format";

import { historySearchParams } from "./search-params";
import type { HistoryRange, HistoryRow } from "./store-history-data";
import { StorePanel } from "./store-panel";

const columns = ["time", "dish", "units", "unit", "originalPrice", "price"] as const;

function csvCell(value: string | number) {
  if (typeof value === "number") return String(value);
  const text = /^(?:[\t\r\n]|\s*[=+@-])/.test(value) ? `'${value}` : value;
  return `"${text.replaceAll('"', '""')}"`;
}

export function StoreHistoryView({
  range,
  report,
}: {
  range: HistoryRange;
  report: { posts: HistoryRow[]; sales: HistoryRow[] } | null;
}) {
  const t = useTranslations("StoreHistory");
  const format = useFormatter();
  const [pending, startTransition] = useTransition();
  const [, setRange] = useQueryStates(historySearchParams, { shallow: false, startTransition });
  const timeOf = (at: string) => {
    const date = new Date(at);
    return `${format.dateTime(date, "day")} ${format.dateTime(date, "time")}`;
  };
  const sections = [
    { key: "posts", rows: report?.posts ?? [] },
    { key: "sales", rows: report?.sales ?? [] },
  ] as const;

  function download() {
    const headings = [t("section"), ...columns.map((column) => t(column))];
    const lines = sections.flatMap(({ key, rows }) =>
      rows.map((row) => [
        t(key),
        timeOf(row.at),
        row.name,
        row.units,
        row.unit,
        row.originalPriceVnd,
        row.priceVnd,
      ]),
    );
    const csv = [headings, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `second-bite-history-${range.since}-${range.until}.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-3">
        <DayRange
          label={t("range")}
          anytime={t("today")}
          from={new Date(`${range.since}T00:00:00Z`)}
          to={new Date(`${range.until}T00:00:00Z`)}
          onChange={(from, to) => void setRange({ from, to })}
        />
        <Button type="button" variant="outline" disabled={pending || !report} onClick={download}>
          <DownloadIcon data-icon="inline-start" />
          {t("download")}
        </Button>
      </div>
      {!report && <output>{t("rangeInvalid")}</output>}
      {report &&
        sections.map(({ key, rows }) => (
          <StorePanel key={key} labelledBy={`history-${key}`}>
            <h2 id={`history-${key}`} className="text-card-title">
              {t(key)}
            </h2>
            {rows.length === 0 ? (
              <p className="text-body-sm text-muted-foreground">{t("empty")}</p>
            ) : (
              <Table aria-label={t(key)}>
                <TableHeader>
                  <TableRow>
                    {columns.map((column) => (
                      <TableHead key={column}>{t(column)}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.key}>
                      <TableCell>{timeOf(row.at)}</TableCell>
                      <TableCell>{row.name}</TableCell>
                      <TableCell>{row.units}</TableCell>
                      <TableCell>{row.unit}</TableCell>
                      <TableCell>{formatPrice(row.originalPriceVnd)}</TableCell>
                      <TableCell>{formatPrice(row.priceVnd)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </StorePanel>
        ))}
    </div>
  );
}
