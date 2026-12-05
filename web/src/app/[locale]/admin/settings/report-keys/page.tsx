import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AdminTopBar } from "@/features/admin/admin-top-bar";
import { ReportKeys } from "@/features/admin/report-keys";
import { SettingsNav } from "@/features/admin/settings-nav";
import { requireAdmin } from "@/features/identity/current-account";
import { sessionHeaders } from "@/features/identity/session";
import { listReportKeys } from "@/lib/api/generated";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Admin.reportKeys");
  return { title: t("title") };
}

// The report keys (#281), a page of the settings: the keys a program reads the report with, read on the server,
// made and revoked in the browser.
export default async function ReportKeysPage() {
  await requireAdmin("/admin/settings/report-keys");
  const [t, { data }] = await Promise.all([
    getTranslations("Admin"),
    listReportKeys({ headers: await sessionHeaders() }),
  ]);

  return (
    <>
      <AdminTopBar
        crumbs={[
          { label: t("settings.title"), href: "/admin/settings" },
          { label: t("reportKeys.title") },
        ]}
      />
      <div className="flex flex-1 flex-col gap-5 px-4 py-6 md:px-8">
        <h1 className="text-page-title text-foreground">{t("settings.title")}</h1>
        <div className="flex flex-col gap-6 md:flex-row md:items-start">
          <SettingsNav />
          <div className="min-w-0 flex-1 md:max-w-4xl">
            <ReportKeys keys={data.items ?? []} />
          </div>
        </div>
      </div>
    </>
  );
}
