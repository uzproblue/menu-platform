import type { Metadata } from "next";
import { LoyaltyBroadcastDetailClient } from "@/app/components/loyalty/loyalty-broadcast-detail-client";
import { getServerT } from "@/lib/i18n/server";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t } = await getServerT();
  const { id } = await params;
  return { title: `${t("broadcasts.detailTitle")} · ${id}` };
}

export default async function LoyaltyBroadcastDetailPage({ params }: Props) {
  const { t } = await getServerT();
  const { id } = await params;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="rounded-2xl border border-foreground/10 bg-background/60 p-5 shadow-lg shadow-foreground/5 ring-1 ring-foreground/5 backdrop-blur-md sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("broadcasts.detailTitle")}
        </h1>
        <p className="mt-2 text-sm text-foreground/60">{t("broadcasts.detailSubtitle")}</p>
        <div className="mt-8">
          <LoyaltyBroadcastDetailClient campaignId={id} />
        </div>
      </div>
    </div>
  );
}
