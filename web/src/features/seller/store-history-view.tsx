"use client";

import { DownloadIcon, TriangleAlertIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useQueryStates } from "nuqs";
import { useState, useTransition } from "react";

import { DayRange } from "@/components/day-range";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPrice } from "@/features/offers/format";
import { usePrice } from "@/features/offers/use-price";
import type { OfferBody } from "@/lib/api/generated";

import { historySearchParams } from "./search-params";
import { vietnamDay } from "./store-day";
import {
  buildHistoryCsv,
  historyPresets,
  matchingHistoryPreset,
  presetHistoryRange,
  type HistoryRange,
  type PostedHistoryRow,
  type SalesHistoryRow,
  type StoreHistoryReport,
} from "./store-history";
import { StorePanel } from "./store-panel";

type SectionTab = "all" | "posts" | "sales";

const statusVariant: Record<OfferBody["status"], "fresh" | "soldOut" | "neutral"> = {
  on_sale: "fresh",
  sold_out: "soldOut",
  closed: "neutral",
  withdrawn: "neutral",
};

function isoToUtcDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function StoreHistoryView({
  today,
  range,
  report,
}: {
  today: string;
  range: HistoryRange;
  report: StoreHistoryReport | null;
}) {
  const t = useTranslations("StoreHistory");
  const format = useFormatter();
  const price = usePrice();
  const [pending, startTransition] = useTransition();
  const [, setRange] = useQueryStates(historySearchParams, { shallow: false, startTransition });
  const [view, setView] = useState<SectionTab>("all");

  const chosenPreset = matchingHistoryPreset(range, today);

  const timeOf = (at: string) => {
    const date = new Date(at);
    return `${format.dateTime(date, "day")} ${format.dateTime(date, "time")}`;
  };

  const windowOf = (startIso: string, endIso: string) => {
    const start = new Date(startIso);
    const end = new Date(endIso);
    const span = `${format.dateTime(start, "time")}–${format.dateTime(end, "time")}`;
    return vietnamDay.format(start) === vietnamDay.format(end)
      ? span
      : `${format.dateTime(start, "dayMonth")} ${span} ${format.dateTime(end, "dayMonth")}`;
  };

  function download() {
    if (!report) return;
    const csv = buildHistoryCsv(report, {
      headings: [
        t("section"),
        t("orderCode"),
        t("time"),
        t("window"),
        t("dish"),
        t("units"),
        t("unitsSold"),
        t("unitsLeft"),
        t("unit"),
        t("originalPrice"),
        t("price"),
        t("originalTotal"),
        t("total"),
        t("status"),
      ],
      postsSection: t("posts"),
      salesSection: t("sales"),
      collectedStatus: t("collectedStatus"),
      statusOf: (status) => t(`offerStatus.${status}`),
      formatDateTime: timeOf,
      formatWindow: windowOf,
    });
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
        <fieldset aria-label={t("presets.label")} className="flex flex-wrap gap-2">
          {historyPresets.map((preset) => (
            <Button
              key={preset}
              type="button"
              variant="choice"
              size="default"
              aria-pressed={chosenPreset === preset}
              onClick={() => {
                const next = presetHistoryRange(preset, today);
                void setRange({ from: isoToUtcDate(next.since), to: isoToUtcDate(next.until) });
              }}
            >
              {t(`presets.${preset}`)}
            </Button>
          ))}
        </fieldset>
        <DayRange
          label={t("range")}
          anytime={t("today")}
          from={isoToUtcDate(range.since)}
          to={isoToUtcDate(range.until)}
          onChange={(from, to) => void setRange({ from, to })}
        />
        <Button
          type="button"
          size="lg"
          className="sm:ms-auto"
          disabled={pending || !report}
          onClick={download}
        >
          <DownloadIcon data-icon="inline-start" aria-hidden />
          {t("download")}
        </Button>
      </div>

      {!report && (
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>{t("rangeInvalidTitle")}</AlertTitle>
          <AlertDescription>{t("rangeInvalid")}</AlertDescription>
        </Alert>
      )}

      {report && (
        <>
          <ul
            aria-label={t("summary.label")}
            className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4"
          >
            <SummaryCard
              label={t("summary.posted")}
              value={format.number(report.summary.unitsPosted)}
              note={t("summary.postedNote", { count: report.summary.postCount })}
            />
            <SummaryCard
              label={t("summary.sold")}
              value={format.number(report.summary.unitsSold)}
              note={t("summary.soldNote", { count: report.summary.orderCount })}
            />
            <SummaryCard
              label={t("summary.revenue")}
              value={formatPrice(report.summary.revenueVnd)}
              note={t("summary.revenueNote")}
            />
            <SummaryCard
              label={t("summary.listValue")}
              value={formatPrice(report.summary.listValueVnd)}
              note={t("summary.listValueNote")}
            />
          </ul>

          <fieldset aria-label={t("tabs.label")} className="flex flex-wrap gap-2">
            {(
              [
                { key: "all", label: t("tabs.all") },
                { key: "posts", label: t("tabs.posts", { count: report.posts.length }) },
                { key: "sales", label: t("tabs.sales", { count: report.sales.length }) },
              ] as const
            ).map(({ key, label }) => (
              <Button
                key={key}
                type="button"
                variant="choice"
                size="default"
                aria-pressed={view === key}
                onClick={() => setView(key)}
              >
                {label}
              </Button>
            ))}
          </fieldset>

          {(view === "all" || view === "posts") && (
            <PostsHistoryPanel
              rows={report.posts}
              timeOf={timeOf}
              windowOf={windowOf}
              price={price}
            />
          )}

          {(view === "all" || view === "sales") && (
            <SalesHistoryPanel rows={report.sales} timeOf={timeOf} price={price} />
          )}
        </>
      )}
    </div>
  );
}

function SummaryCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <li className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 text-card-foreground md:p-5">
      <span className="text-body-sm text-muted-foreground">{label}</span>
      <span className="text-page-title">{value}</span>
      <span className="text-body-sm text-muted-foreground">{note}</span>
    </li>
  );
}

function PostsHistoryPanel({
  rows,
  timeOf,
  windowOf,
  price,
}: {
  rows: readonly PostedHistoryRow[];
  timeOf: (at: string) => string;
  windowOf: (start: string, end: string) => string;
  price: (amount: number) => string;
}) {
  const t = useTranslations("StoreHistory");
  const format = useFormatter();
  return (
    <StorePanel labelledBy="history-posts">
      <h2 id="history-posts" className="text-card-title">
        {t("posts")}
      </h2>
      {rows.length === 0 ? (
        <p className="text-body-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <Table aria-label={t("posts")}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("time")}</TableHead>
              <TableHead>{t("dish")}</TableHead>
              <TableHead>{t("window")}</TableHead>
              <TableHead className="text-right">{t("units")}</TableHead>
              <TableHead className="text-right">{t("unitsSold")}</TableHead>
              <TableHead className="text-right">{t("unitsLeft")}</TableHead>
              <TableHead>{t("unit")}</TableHead>
              <TableHead className="text-right">{t("originalPrice")}</TableHead>
              <TableHead className="text-right">{t("price")}</TableHead>
              <TableHead>{t("status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap">{timeOf(row.createdAt)}</TableCell>
                <TableCell>
                  <span className="text-body-sm-strong">{row.name}</span>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {windowOf(row.windowStart, row.windowEnd)}
                </TableCell>
                <TableCell className="text-right">{format.number(row.units)}</TableCell>
                <TableCell className="text-right">{format.number(row.unitsSold)}</TableCell>
                <TableCell className="text-right">{format.number(row.unitsLeft)}</TableCell>
                <TableCell>{row.unit}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {formatPrice(row.originalPriceVnd)}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {price(row.priceVnd)}
                </TableCell>
                <TableCell>
                  <Badge variant={statusVariant[row.status]}>
                    {t(`offerStatus.${row.status}`)}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </StorePanel>
  );
}

function SalesHistoryPanel({
  rows,
  timeOf,
  price,
}: {
  rows: readonly SalesHistoryRow[];
  timeOf: (at: string) => string;
  price: (amount: number) => string;
}) {
  const t = useTranslations("StoreHistory");
  const format = useFormatter();
  return (
    <StorePanel labelledBy="history-sales">
      <h2 id="history-sales" className="text-card-title">
        {t("sales")}
      </h2>
      {rows.length === 0 ? (
        <p className="text-body-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <Table aria-label={t("sales")}>
          <TableHeader>
            <TableRow>
              <TableHead>{t("orderCode")}</TableHead>
              <TableHead>{t("time")}</TableHead>
              <TableHead>{t("dish")}</TableHead>
              <TableHead className="text-right">{t("units")}</TableHead>
              <TableHead>{t("unit")}</TableHead>
              <TableHead className="text-right">{t("originalPrice")}</TableHead>
              <TableHead className="text-right">{t("price")}</TableHead>
              <TableHead className="text-right">{t("total")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell className="whitespace-nowrap">
                  <span className="text-body-sm-strong">{row.orderNumber}</span>
                </TableCell>
                <TableCell className="whitespace-nowrap">{timeOf(row.collectedAt)}</TableCell>
                <TableCell>
                  <span className="text-body-sm-strong">{row.name}</span>
                </TableCell>
                <TableCell className="text-right">{format.number(row.units)}</TableCell>
                <TableCell>{row.unit}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {formatPrice(row.originalPriceVnd)}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {price(row.priceVnd)}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <span className="text-body-sm-strong">{price(row.saleTotalVnd)}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </StorePanel>
  );
}
