import type { Metadata } from "next";
import { LinksPageClient } from "@/app/components/links/links-page-client";
import { getServerT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: `${t("links.title")} · Menu Platform` };
}

export default async function LinksSettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <LinksPageClient />
    </div>
  );
}
