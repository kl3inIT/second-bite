"use client";

import { revalidateLogic } from "@tanstack/react-form";
import { CheckIcon, CopyIcon, KeyRoundIcon, PlusIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { z } from "zod";

import { refuse, useAppForm } from "@/components/form/app-form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useRouter } from "@/i18n/navigation";
import { failureOf } from "@/lib/api/client";
import { createReportKey, revokeReportKey, type ReportKeyBody } from "@/lib/api/generated";

const COPIED_MS = 2000;
const MAX_NAME = 100;

/**
 * The report keys (#281, #284), a page of the settings: each key a program sends to read the reports, the workbook and the shift report,
 * listed by name and first characters, never by the key itself, which is shown once when it is made.
 */
export function ReportKeys({ keys }: { keys: ReportKeyBody[] }) {
  const t = useTranslations("Admin.reportKeys");

  return (
    <Card size="lg">
      <CardHeader>
        <CardTitle>
          <h2>{t("title")}</h2>
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
        <CardAction>
          <CreateReportKey />
        </CardAction>
      </CardHeader>
      <CardContent>
        {keys.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <KeyRoundIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>{t("empty.title")}</EmptyTitle>
              <EmptyDescription>{t("empty.body")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul aria-label={t("list")} className="flex flex-col divide-y divide-border">
            {keys.map((key) => (
              <ReportKeyRow key={key.id} reportKey={key} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** One key: its name and first characters, who made it and when, its last use, and its state. */
function ReportKeyRow({ reportKey }: { reportKey: ReportKeyBody }) {
  const t = useTranslations("Admin.reportKeys");
  const format = useFormatter();
  const at = (iso: string) => ({
    time: format.dateTime(new Date(iso), "time"),
    day: format.dateTime(new Date(iso), "day"),
  });
  const revoked = reportKey.revokedAt !== undefined;

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-body-sm-strong text-foreground">{reportKey.name}</span>
          <code className="rounded-md bg-muted px-1.5 text-label text-muted-foreground">
            {reportKey.prefix}…
          </code>
          {revoked ? (
            <Badge variant="neutral">{t("revoked")}</Badge>
          ) : (
            <Badge variant="success">
              <CheckIcon data-icon="inline-start" aria-hidden />
              {t("active")}
            </Badge>
          )}
        </div>
        <p className="text-body-sm text-muted-foreground">
          {reportKey.createdBy
            ? t("createdBy", { name: reportKey.createdBy, ...at(reportKey.createdAt) })
            : t("createdByDeleted", at(reportKey.createdAt))}
        </p>
        <p className="text-body-sm text-muted-foreground">
          {reportKey.lastUsedAt ? t("lastUsed", at(reportKey.lastUsedAt)) : t("neverUsed")}
          {reportKey.revokedAt && <> · {t("revokedAt", at(reportKey.revokedAt))}</>}
        </p>
      </div>
      {!revoked && <RevokeReportKey reportKey={reportKey} />}
    </li>
  );
}

/**
 * Makes a key by name, then shows it once in the same dialog with a button that copies it; closing the dialog
 * forgets it, and the list read again shows only its first characters.
 */
function CreateReportKey() {
  const t = useTranslations("Admin.reportKeys");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [made, setMade] = useState<string>();

  const form = useAppForm({
    defaultValues: { name: "" },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: z.object({
        name: z.string().trim().min(1, t("create.invalid")).max(MAX_NAME, t("create.invalid")),
      }),
    },
    onSubmit: async ({ value, formApi }) => {
      try {
        const { data } = await createReportKey({ body: { name: value.name.trim() } });
        setMade(data.key);
      } catch (error) {
        refuse(formApi, error, { IDENTITY_REPORT_KEY_NAME_INVALID: "name" });
        return;
      }
      formApi.reset();
      router.refresh();
    },
  });

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setMade(undefined);
      form.reset();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button />}>
        <PlusIcon data-icon="inline-start" aria-hidden />
        {t("create.open")}
      </DialogTrigger>
      <DialogContent>
        {made ? (
          <ShownKey reportKey={made} onDone={() => onOpenChange(false)} />
        ) : (
          <form
            id={form.formId}
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <DialogHeader>
              <DialogTitle>{t("create.title")}</DialogTitle>
              <DialogDescription>{t("create.description")}</DialogDescription>
            </DialogHeader>
            <form.AppField name="name">
              {(field) => (
                <field.TextField
                  label={t("create.name")}
                  required
                  autoComplete="off"
                  maxLength={MAX_NAME}
                  placeholder={t("create.placeholder")}
                />
              )}
            </form.AppField>
            <form.AppForm>
              <form.FormError title={t("create.failed")} fallback={t("create.unreachable")} />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  {t("create.cancel")}
                </Button>
                <form.SubmitButton>{t("create.submit")}</form.SubmitButton>
              </DialogFooter>
            </form.AppForm>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The key just made, read-only and selected on focus, with the button that copies it. */
function ShownKey({ reportKey, onDone }: { reportKey: string; onDone: () => void }) {
  const t = useTranslations("Admin.reportKeys.shown");
  const id = useId();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(reportKey);
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      // Without the clipboard the key is still in the field, to select and copy by hand.
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>{t("label")}</Label>
        <div className="flex flex-col gap-2">
          <Input
            id={id}
            readOnly
            value={reportKey}
            spellCheck={false}
            autoComplete="off"
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button type="button" variant="outline" onClick={() => void copy()}>
            {copied ? (
              <CheckIcon data-icon="inline-start" aria-hidden />
            ) : (
              <CopyIcon data-icon="inline-start" aria-hidden />
            )}
            {t("copy")}
          </Button>
        </div>
        <output className="text-body-sm text-muted-foreground">{copied ? t("copied") : ""}</output>
      </div>
      <DialogFooter>
        <Button type="button" onClick={onDone}>
          {t("done")}
        </Button>
      </DialogFooter>
    </div>
  );
}

/** Revokes a key after asking; a refusal stays in a toast. */
function RevokeReportKey({ reportKey }: { reportKey: ReportKeyBody }) {
  const t = useTranslations("Admin.reportKeys.revoke");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { name } = reportKey;

  const confirm = async () => {
    setBusy(true);
    try {
      await revokeReportKey({ path: { keyId: reportKey.id } });
      toast.add({ type: "success", title: t("done", { name }) });
      setOpen(false);
      router.refresh();
    } catch (error) {
      const { detail, reference } = failureOf(error);
      toast.add({
        type: "error",
        title: t("failed", { name }),
        description: [detail ?? t("unreachable"), reference && `(${reference})`]
          .filter(Boolean)
          .join(" "),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("open")}
        <span className="sr-only"> {name}</span>
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("title", { name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={busy} onClick={() => void confirm()}>
              {busy && <Spinner data-icon="inline-start" />}
              {t("confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
