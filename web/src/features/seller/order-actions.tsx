"use client";

import { revalidateLogic } from "@tanstack/react-form";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { z } from "zod";

import { FailureAlert, type Failure } from "@/components/failure-alert";
import { refuse, useAppForm } from "@/components/form/app-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { usePathname, useRouter } from "@/i18n/navigation";
import { failureOf } from "@/lib/api/client";
import { handOverOrder, markOrderReady, refuseOrder, reopenOrder } from "@/lib/api/generated";

import { cn } from "@/lib/utils";

import { Chip } from "./chip";
import { type CancelReason, cancelReasons } from "./store-orders";

/** What the seller's buttons share: one request at a time, the list read again after it, and its failure said. */
function useOrderAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState<Failure>();

  function run(request: () => Promise<unknown>, after?: () => void) {
    setFailed(undefined);
    startTransition(async () => {
      try {
        await request();
        after?.();
        router.refresh();
      } catch (error) {
        setFailed(failureOf(error));
      }
    });
  }

  return { pending, failed, run, router };
}

/**
 * "Đã giao": hands the order over and leaves `undo` in the list's address, which raises the toast with "Hoàn tác"
 * (Figma Q5d). From an order's own page the list it returns to is `listPath`, with its day; from the list it is the
 * page itself.
 */
function useHandOver(orderId: string, listPath?: string) {
  const pathname = usePathname();
  const action = useOrderAction();
  const { run, router } = action;

  const handOver = () =>
    run(
      () => handOverOrder({ path: { orderId } }),
      () => {
        const [path, search] = listPath ? listPath.split("?") : [pathname, window.location.search];
        const query = Object.fromEntries(new URLSearchParams(search));
        router.replace({ pathname: path, query: { ...query, undo: orderId } }, { scroll: false });
      },
    );

  return { ...action, handOver };
}

function Failed({ failed }: { failed: Failure }) {
  const t = useTranslations("StoreOrders");
  return <FailureAlert failure={failed} fallback={t("failed")} />;
}

// The two buttons of an order still open (Figma Q5h, Q5i, Q5j, Q5k): "Hủy đơn", which asks for a reason, and
// the next step. While the order is being prepared that is "Báo sẵn sàng", which tells the customer to come
// (SEC-102); once it is ready it is "Đã giao", which ends the order at once — the customer pays the seller in
// cash at the counter — and leaves "Hoàn tác" on a line at the foot (Q5d) for a tap by mistake. From an order's
// own page the list it returns to is `listPath`; from the list it is the page itself.
export function OrderActions({
  orderId,
  name,
  stage,
  listPath,
  fill,
}: {
  orderId: string;
  name: string;
  stage: "preparing" | "ready";
  listPath?: string;
  /** The buttons share the width of their place, as on an order's own page. */
  fill?: boolean;
}) {
  const t = useTranslations("StoreOrders");
  const { pending, failed, run, handOver } = useHandOver(orderId, listPath);
  const [asking, setAsking] = useState(false);

  return (
    <div
      className={cn(
        "relative z-10 flex flex-col items-end gap-2 max-md:w-full max-md:items-stretch",
        fill && "w-full items-stretch",
      )}
    >
      <div className={cn("flex items-center gap-2", fill && "w-full")}>
        <Button
          type="button"
          variant="outline"
          className={cn("max-md:flex-1", fill && "flex-1")}
          disabled={pending}
          onClick={() => setAsking(true)}
        >
          {t("cancel")}
        </Button>
        {stage === "preparing" ? (
          <Button
            type="button"
            className={cn("max-md:flex-1", fill && "flex-1")}
            disabled={pending}
            onClick={() => run(() => markOrderReady({ path: { orderId } }))}
          >
            {pending && <Spinner data-icon="inline-start" />}
            {t("markReady")}
          </Button>
        ) : (
          <Button
            type="button"
            className={cn("max-md:flex-1", fill && "flex-1")}
            disabled={pending}
            onClick={handOver}
          >
            {pending && <Spinner data-icon="inline-start" />}
            {t("deliver")}
          </Button>
        )}
      </div>
      {failed && <Failed failed={failed} />}
      <CancelDialog open={asking} onOpenChange={setAsking} orderId={orderId} name={name} />
    </div>
  );
}

// "Hủy đơn" (Figma Q5c): the reason is chosen from the few the pilot's counter meets, and "another reason" asks
// for the words. Customers who did not come give their portions back; the server does that. The dialog is a
// form (docs/guidelines/web.md › Forms) that starts again each time it opens.
function CancelDialog({
  open,
  onOpenChange,
  orderId,
  name,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  name: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        {open && (
          <CancelOrderForm orderId={orderId} name={name} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CancelOrderForm({
  orderId,
  name,
  onDone,
}: {
  orderId: string;
  name: string;
  onDone: () => void;
}) {
  const t = useTranslations("StoreOrders");
  const router = useRouter();

  const form = useAppForm({
    defaultValues: { reason: "no_answer" as CancelReason, note: "" },
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: z.object({ reason: z.enum(cancelReasons), note: z.string().max(200) }),
    },
    onSubmit: async ({ value, formApi }) => {
      try {
        await refuseOrder({
          path: { orderId },
          body: {
            reason: value.reason,
            ...(value.reason === "other" && value.note.trim() ? { note: value.note.trim() } : {}),
          },
        });
      } catch (error) {
        refuse(formApi, error);
        return;
      }
      onDone();
      router.refresh();
    },
  });

  return (
    <form
      id={form.formId}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("cancelDialog.title", { name })}</DialogTitle>
        <DialogDescription>{t("cancelDialog.body")}</DialogDescription>
      </DialogHeader>
      <form.AppField name="reason">
        {(field) => (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">{t("reasonLabel")}</legend>
            <div className="-my-1 flex flex-wrap gap-x-2">
              {cancelReasons.map((value) => (
                <Chip
                  key={value}
                  selected={field.state.value === value}
                  onClick={() => field.handleChange(value)}
                >
                  {t(`reason.${value}`)}
                </Chip>
              ))}
            </div>
          </fieldset>
        )}
      </form.AppField>
      <form.Subscribe selector={(state) => state.values.reason === "other"}>
        {(other) =>
          other && (
            <form.AppField name="note">
              {(field) => (
                <field.TextField
                  label={t("cancelDialog.note")}
                  placeholder={t("cancelDialog.note")}
                  maxLength={200}
                />
              )}
            </form.AppField>
          )
        }
      </form.Subscribe>
      <form.AppForm>
        <form.FormError fallback={t("failed")} />
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(submitting) => (
            <DialogFooter className="max-sm:flex-row">
              <Button
                type="button"
                variant="outline"
                className="max-sm:flex-1"
                disabled={submitting}
                onClick={onDone}
              >
                {t("cancelDialog.back")}
              </Button>
              <form.SubmitButton className="max-sm:flex-1">
                {t("cancelDialog.confirm")}
              </form.SubmitButton>
            </DialogFooter>
          )}
        </form.Subscribe>
      </form.AppForm>
    </form>
  );
}

// "Xác nhận đã giao" on an order whose window ran out while the server still takes a late hand-over
// (`handOverUntil`): staff who gave the food over but did not press "Đã giao" in time confirm it, as "Đã giao" does.
export function LateHandOverButton({
  orderId,
  listPath,
  fill,
}: {
  orderId: string;
  listPath?: string;
  fill?: boolean;
}) {
  const t = useTranslations("StoreOrders");
  const { pending, failed, handOver } = useHandOver(orderId, listPath);

  return (
    <div
      className={cn(
        "relative z-10 flex flex-col items-end gap-2 max-md:w-full max-md:items-stretch",
        fill && "w-full items-stretch",
      )}
    >
      <Button type="button" disabled={pending} onClick={handOver}>
        {pending && <Spinner data-icon="inline-start" />}
        {t("confirmLate")}
      </Button>
      {failed && <Failed failed={failed} />}
    </div>
  );
}

// "Hoàn tác" on an order handed over, or one the seller cancelled (Figma Q5e, Q5f): it is held again, and its
// portions are taken again when the cancelling had given them back.
export function ReopenButton({ orderId }: { orderId: string }) {
  const t = useTranslations("StoreOrders");
  const { pending, failed, run } = useOrderAction();

  return (
    <div className="relative z-10 flex flex-col items-end gap-2 max-md:w-full max-md:items-stretch">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => run(() => reopenOrder({ path: { orderId } }))}
      >
        {pending && <Spinner data-icon="inline-start" />}
        {t("reopen")}
      </Button>
      {failed && <Failed failed={failed} />}
    </div>
  );
}
