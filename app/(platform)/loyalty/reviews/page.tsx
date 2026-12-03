import type { Metadata } from "next";
import { LoyaltyReviewsClient } from "@/app/components/loyalty/loyalty-reviews-client";
import { getServerT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: `${t("reviews.pageTitle")} - Menu Platform` };
}

export default async function LoyaltyReviewsPage() {
  const { t } = await getServerT();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t("reviews.pageTitle")}</h1>
        <p className="mt-2 text-sm text-foreground/60">{t("reviews.pageSubtitle")}</p>
      </header>
      <LoyaltyReviewsClient />
    </div>
  );
}
