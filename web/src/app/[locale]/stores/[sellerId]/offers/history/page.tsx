import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireStore } from "@/features/seller/require-store";
import { loadHistorySearchParams } from "@/features/seller/search-params";
import { shiftDay, vietnamToday } from "@/features/seller/store-day";
import { getStoreHistory } from "@/features/seller/store-history-data";
import { StoreHistoryView } from "@/features/seller/store-history-view";
import { StoreTitleRow } from "@/features/seller/store-title-row";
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
  const valid = since <= until && until <= today && until <= shiftDay(since, 30);
  const report = valid ? await getStoreHistory(sellerId, range) : null;

  return (
    <>
      <StoreTitleRow title={t("title")} />
      <StoreHistoryView range={range} report={report} />
    </>
  );
}

export default function StoreHistoryPage(props: HistoryPageProps) {
  return (
    <Suspense fallback={<Skeleton shape="card" className="h-60" />}>
      <History {...props} />
    </Suspense>
  );
}
