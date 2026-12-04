"use client";

import { ChevronDown } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { InfoTip } from "@/components/info-tip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { WheelPicker } from "@/components/ui/wheel-picker";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";

import { clockOf, lengthIsAllowed, minutesUntil, nextStart, startSuggestions } from "./post-draft";
import { vietnamDay } from "./store-day";

const LENGTHS = [60, 90, 120, 180] as const;
type Clock = { hour: number; minute: number };

/** Clock choices fill one row each. A new post starts empty so the seller must pick both start and end. */
export function WindowChoices({
  now,
  start,
  minutes,
  onStart,
  onMinutes,
}: {
  now: Date;
  start: Date | null;
  minutes: number | null;
  onStart: (at: Date) => void;
  onMinutes: (minutes: number) => void;
}) {
  const t = useTranslations("PostDrawer");
  const format = useFormatter();
  const endLabel = useId();
  const choices = startSuggestions(now);
  const customStart = start !== null && !choices.some((at) => at.getTime() === start.getTime());
  const end = start && minutes !== null ? new Date(start.getTime() + minutes * 60_000) : null;
  const customEnd = minutes !== null && !(LENGTHS as readonly number[]).includes(minutes);
  const time = (at: Date) => format.dateTime(at, "time");
  const spansTwoDays =
    start !== null && end !== null && vietnamDay.format(end) !== vietnamDay.format(start);
  return (
    <section aria-labelledby="post-pickup" className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 id="post-pickup" className="text-title-lg">
          {t("pickupTitle")}
        </h3>
        {start && end ? (
          <Badge
            variant="pickup"
            render={<output aria-live="polite" />}
            aria-label={t("pickupTitle")}
          >
            {t("timeRange", { from: time(start), until: time(end) })}
          </Badge>
        ) : (
          <Badge
            variant="neutral"
            render={<output aria-live="polite" />}
            aria-label={t("pickupTitle")}
          >
            {t("pickupUnset")}
          </Badge>
        )}
      </div>
      {start && end ? (
        <p className="text-note text-muted-foreground">
          {spansTwoDays
            ? t("pickupDates", {
                from: format.dateTime(start, "dayMonth"),
                until: format.dateTime(end, "dayMonth"),
              })
            : t("pickupDate", { date: format.dateTime(start, "day") })}
        </p>
      ) : start ? (
        <p className="text-note text-muted-foreground">
          {t("pickupEndRequired", {
            date: format.dateTime(start, "day"),
            from: time(start),
          })}
        </p>
      ) : (
        <p className="text-note text-muted-foreground">{t("pickupRequired")}</p>
      )}
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-title">{t("startLabel")}</legend>
        <div className="grid grid-cols-5 gap-2">
          {choices.map((at) => (
            <Button
              key={at.toISOString()}
              type="button"
              variant="choice"
              size="choice"
              aria-pressed={start !== null && at.getTime() === start.getTime()}
              onClick={() => onStart(at)}
            >
              {time(at)}
            </Button>
          ))}
          <TimeChoice
            title={t("customStart")}
            selected={customStart}
            label={customStart && start ? time(start) : t("other")}
            value={clockOf(start ?? now)}
            onApply={(value) => onStart(nextStart(value.hour, value.minute, now))}
          />
        </div>
      </fieldset>
      {/* The hint sits beside the label, outside the group, so the group's name and buttons stay its own (Figma L1). */}
      <div className="flex min-w-0 flex-col gap-2">
        <span className="mb-2 flex items-center gap-1.5">
          <span id={endLabel} className="text-title">
            {t("endLabel")}
          </span>
          <InfoTip label={t("hintFor", { label: t("endLabel") })}>{t("endHint")}</InfoTip>
        </span>
        <fieldset aria-labelledby={endLabel} className="flex min-w-0 flex-col gap-2">
          <div className="grid grid-cols-5 gap-2">
            {LENGTHS.map((length) => (
              <Button
                key={length}
                type="button"
                variant="choice"
                size="choice"
                disabled={start === null}
                aria-pressed={start !== null && minutes === length}
                onClick={() => onMinutes(length)}
              >
                {start
                  ? time(new Date(start.getTime() + length * 60_000))
                  : t(`endDuration.${length}`)}
              </Button>
            ))}
            <TimeChoice
              title={t("customEnd")}
              disabled={start === null}
              selected={customEnd}
              label={customEnd && end ? time(end) : t("other")}
              value={clockOf(end ?? new Date((start ?? now).getTime() + 60 * 60_000))}
              check={
                start
                  ? (value) => lengthIsAllowed(minutesUntil(start, value.hour, value.minute))
                  : undefined
              }
              onApply={(value) => {
                if (start) onMinutes(minutesUntil(start, value.hour, value.minute));
              }}
            />
          </div>
        </fieldset>
      </div>
    </section>
  );
}

function TimeChoice({
  title,
  selected,
  disabled,
  label,
  value,
  check,
  onApply,
}: {
  title: string;
  selected: boolean;
  disabled?: boolean;
  label: string;
  value: Clock;
  check?: (value: Clock) => boolean;
  onApply: (value: Clock) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={!disabled && open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        aria-label={`${title}: ${label}`}
        aria-pressed={selected}
        render={<Button type="button" variant="choice" size="choice" disabled={disabled} />}
      >
        {label}
        {!selected && <ChevronDown className="size-3" aria-hidden />}
      </PopoverTrigger>
      <PopoverContent align="end" side="top" variant="editor">
        {open && (
          <TimeEditor
            value={value}
            title={title}
            check={check}
            onCancel={() => setOpen(false)}
            onApply={(next) => {
              onApply(next);
              setOpen(false);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

function TimeEditor({
  title,
  value,
  check,
  onCancel,
  onApply,
}: {
  title: string;
  value: Clock;
  check?: (value: Clock) => boolean;
  onCancel: () => void;
  onApply: (value: Clock) => void;
}) {
  const t = useTranslations("PostDrawer");
  const [hour, setHour] = useState(value.hour);
  const [minute, setMinute] = useState(value.minute);
  const [attempted, setAttempted] = useState(false);
  const next = { hour, minute };
  const valid = !check || check(next);
  return (
    <>
      <PopoverTitle>{title}</PopoverTitle>
      <div className="grid grid-cols-2 gap-3">
        <WheelPicker
          label={t("hour")}
          value={hour}
          onValueChange={setHour}
          count={24}
          invalid={attempted && !valid}
        />
        <WheelPicker
          label={t("minute")}
          value={minute}
          onValueChange={setMinute}
          count={60}
          invalid={attempted && !valid}
        />
      </div>
      <PopoverDescription>{t("timeHint")}</PopoverDescription>
      {attempted && !valid && <FieldError>{t("endInvalid")}</FieldError>}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button
          type="button"
          onClick={() => {
            setAttempted(true);
            if (valid) onApply(next);
          }}
        >
          {t("apply")}
        </Button>
      </div>
    </>
  );
}
