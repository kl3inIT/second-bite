import { ChevronLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { PushedMarker } from "@/features/seller/pushed-marker";
import { requireStore } from "@/features/seller/require-store";
import { loadHistorySearchParams } from "@/features/seller/search-params";
import { vietnamToday } from "@/features/seller/store-day";
import { isValidHistoryRange } from "@/features/seller/store-history";
import { getStoreHistory } from "@/features/seller/store-history-data";
import { StoreHistoryView } from "@/features/seller/store-history-view";
import { Link } from "@/i18n/navigation";
import { pageMetadata } from "@/lib/seo";

type HistoryPageProps = PageProps<"/[locale]/stores/[sellerId]/offers/history">;

export async function generateMetadata({ params }: HistoryPageProps): Promise<Metadata> {
  const t = await getTranslations("StoreHistory");
  return pageMetadata({ locale: (await params).locale, title: t("title"), index: false });
}

async function History({ params, searchParams }: HistoryPageProps) {
  const { sellerId } = await params;
  const [t, query] = await Promise.all([
    getTranslations("StoreHistory"),
    searchParams,
    requireStore(sellerId, `/stores/${sellerId}/offers/history`),
  ]);
  const filter = loadHistorySearchParams(query);
  const today = vietnamToday();
  const since = filter.from?.toISOString().slice(0, 10) ?? today;
  const until = filter.to?.toISOString().slice(0, 10) ?? since;
  const range = { since, until };
  const report = isValidHistoryRange(range, today) ? await getStoreHistory(sellerId, range) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 max-md:hidden">
        <Link
          href={`/stores/${sellerId}/offers`}
          className="flex min-h-11 w-fit items-center gap-1 text-body-sm-strong text-primary"
        >
          <ChevronLeftIcon aria-hidden className="size-4" />
          {t("backToPosts")}
        </Link>
        <h1 className="text-page-title">{t("title")}</h1>
      </div>
      <h1 className="sr-only md:hidden">{t("title")}</h1>
      <StoreHistoryView today={today} range={range} report={report} />
    </div>
  );
}

export default function StoreHistoryPage(props: HistoryPageProps) {
  return (
    <>
      <PushedMarker />
      <Suspense fallback={<Skeleton shape="card" className="h-60" />}>
        <History {...props} />
      </Suspense>
    </>
  );
}
