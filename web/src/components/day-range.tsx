"use client";

import { CalendarIcon } from "lucide-react";
import { useFormatter, useLocale } from "next-intl";
import { useState } from "react";
import { enUS, vi } from "react-day-picker/locale";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const vietnamDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });

/** Midnight UTC of Vietnam's current calendar day, matching the calendar's `timeZone="UTC"`. */
function vietnamTodayUtc(): Date {
  return new Date(`${vietnamDay.format(new Date())}T00:00:00Z`);
}

/**
 * A single day or range of days in a filter bar (Figma Admin/DateRange): "label: from – to" (or "label: day"
 * when one day is chosen) on a field, a calendar under it, and `anytime` to reset it. Days are whole days in
 * Vietnam's calendar, today the last that can be chosen.
 */
export function DayRange({
  label,
  anytime,
  from,
  to,
  onChange,
}: {
  label: string;
  anytime: string;
  from: Date | null;
  to: Date | null;
  onChange: (from: Date | null, to: Date | null) => void;
}) {
  const format = useFormatter();
  const locale = useLocale();
  const [today] = useState(vietnamTodayUtc);
  const day = (d: Date) => format.dateTime(d, "calendarDay");
  const end = to ?? from;
  const sameDay = from !== null && end !== null && from.getTime() === end.getTime();

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="field" />}>
        <CalendarIcon data-icon="inline-start" />
        <span className="text-muted-foreground">{label}:</span>
        <span className="text-body-sm-strong">
          {from ? (sameDay ? day(from) : `${day(from)} – ${day(end ?? from)}`) : anytime}
        </span>
      </PopoverTrigger>
      <PopoverContent align="start">
        <Calendar
          mode="range"
          locale={locale === "vi" ? vi : enUS}
          timeZone="UTC"
          selected={from ? { from, to: end ?? from } : undefined}
          onSelect={(range) => onChange(range?.from ?? null, range?.to ?? range?.from ?? null)}
          disabled={{ after: today }}
        />
        {from && (
          <div className="border-t border-border p-2">
            <Button variant="ghost" className="w-full" onClick={() => onChange(null, null)}>
              {anytime}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
