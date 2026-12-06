import type { Metadata } from "next";
import { getServerSession } from "next-auth/next";
import { LoyaltyMembersClient } from "@/app/components/loyalty/loyalty-members-client";
import { authOptions } from "@/lib/auth-options";
import { getServerT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerT();
  return { title: `${t("loyalty.membersTitle")} · Menu Platform` };
}

export default async function LoyaltyMembersPage() {
  const { t } = await getServerT();
  const session = await getServerSession(authOptions);
  const isOwner = Boolean(session?.user?.isOwner);

  return (
    <div className="mx-auto w-full max-w-[1600px] flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("loyalty.membersTitle")}
        </h1>
        <p className="mt-2 text-sm text-foreground/60">
          {t("loyalty.membersSubtitle")}
        </p>
      </header>
      <LoyaltyMembersClient isOwner={isOwner} />
    </div>
  );
}
