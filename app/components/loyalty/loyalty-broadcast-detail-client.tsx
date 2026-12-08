"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { MarketingCampaign } from "@/lib/loyalty-api/marketing-campaigns";
import { useI18n } from "../i18n-provider";

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string; error?: string };
    return data.message ?? data.error ?? fallback;
  } catch {
    return fallback;
  }
}

function successRate(c: MarketingCampaign): string {
  if (c.targeted <= 0) return "—";
  return `${Math.round((c.succeeded / c.targeted) * 100)}%`;
}

function formatWhen(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function statusLabel(
  status: string,
  t: (key: string) => string,
): string {
  if (status === "completed") return t("broadcasts.statusCompleted");
  if (status === "sending") return t("broadcasts.statusSending");
  if (status === "failed") return t("broadcasts.statusFailed");
  return status;
}

function formatFilterValue(value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number" || typeof value === "string") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function filterLabel(key: string, t: (key: string) => string): string {
  const map: Record<string, string> = {
    q: t("broadcasts.filterQ"),
    status: t("common.status"),
    marketingConsent: t("broadcasts.filterMarketingConsent"),
    lastVisitedFrom: t("broadcasts.filterLastVisitedFrom"),
    lastVisitedTo: t("broadcasts.filterLastVisitedTo"),
    minVisits: t("broadcasts.filterMinVisits"),
    maxVisits: t("broadcasts.filterMaxVisits"),
    minBalance: t("broadcasts.filterMinBalance"),
    maxBalance: t("broadcasts.filterMaxBalance"),
    minSpend: t("broadcasts.filterMinSpend"),
    maxSpend: t("broadcasts.filterMaxSpend"),
    verified: t("loyalty.verifiedFilter"),
    hasWallet: t("broadcasts.filterHasWallet"),
    walletPlatform: t("loyalty.walletCol"),
    iikoMatched: t("broadcasts.filterIikoMatched"),
    acquisitionSource: t("loyalty.acquisitionSourceFilter"),
  };
  return map[key] ?? key;
}

export function LoyaltyBroadcastDetailClient({ campaignId }: { campaignId: string }) {
  const { t, locale } = useI18n();
  const [campaign, setCampaign] = useState<MarketingCampaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/settings/loyalty/marketing-campaigns/${encodeURIComponent(campaignId)}`,
      );
      if (!res.ok) {
        setError(await readErrorMessage(res, t("broadcasts.detailLoadFailed")));
        setCampaign(null);
        return;
      }
      const data = (await res.json()) as { campaign?: MarketingCampaign };
      if (!data.campaign) {
        setError(t("broadcasts.detailNotFound"));
        setCampaign(null);
        return;
      }
      setCampaign(data.campaign);
    } catch {
      setError(t("broadcasts.detailLoadFailed"));
      setCampaign(null);
    } finally {
      setLoading(false);
    }
  }, [campaignId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!campaign || campaign.status !== "sending") return;
    const id = window.setInterval(() => {
      void (async () => {
        try {
          const res = await fetch(
            `/api/settings/loyalty/marketing-campaigns/${encodeURIComponent(campaignId)}`,
          );
          if (!res.ok) return;
          const data = (await res.json()) as { campaign?: MarketingCampaign };
          if (data.campaign) setCampaign(data.campaign);
        } catch {
          /* ignore */
        }
      })();
    }, 4000);
    return () => window.clearInterval(id);
  }, [campaign?.status, campaignId]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-4 w-40 animate-pulse rounded bg-foreground/10" />
        <div className="h-24 animate-pulse rounded-xl bg-foreground/5" />
        <div className="h-32 animate-pulse rounded-xl bg-foreground/5" />
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="space-y-4">
        <Link
          href="/loyalty/broadcasts"
          className="text-sm text-foreground/60 underline-offset-2 hover:underline"
        >
          {t("broadcasts.backToList")}
        </Link>
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {error ?? t("broadcasts.detailNotFound")}
        </p>
      </div>
    );
  }

  const filterEntries = Object.entries(campaign.filters ?? {}).filter(
    ([, value]) => value !== undefined && value !== null && value !== "",
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/loyalty/broadcasts"
          className="text-sm text-foreground/60 underline-offset-2 hover:underline"
        >
          {t("broadcasts.backToList")}
        </Link>
        <span className="rounded-full border border-foreground/15 px-2.5 py-0.5 text-xs font-medium text-foreground/70">
          {statusLabel(campaign.status, t)}
        </span>
      </div>

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt className="text-xs uppercase tracking-wide text-foreground/50">
            {t("broadcasts.colWhen")}
          </dt>
          <dd className="mt-1 text-sm">{formatWhen(campaign.createdAt, locale)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-foreground/50">
            {t("broadcasts.completedAt")}
          </dt>
          <dd className="mt-1 text-sm">{formatWhen(campaign.completedAt, locale)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-foreground/50">
            {t("broadcasts.colSender")}
          </dt>
          <dd className="mt-1 font-mono text-sm">
            {campaign.senderPhoneE164 || "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-foreground/50">
            {t("broadcasts.channel")}
          </dt>
          <dd className="mt-1 text-sm capitalize">{campaign.channel || "—"}</dd>
        </div>
      </dl>

      <section>
        <h2 className="text-sm font-medium text-foreground/70">
          {t("broadcasts.colMessage")}
        </h2>
        <p className="mt-2 whitespace-pre-wrap rounded-xl border border-foreground/10 bg-foreground/[0.02] px-4 py-3 text-sm leading-relaxed">
          {campaign.message}
        </p>
      </section>

      <section>
        <h2 className="text-sm font-medium text-foreground/70">
          {t("broadcasts.statsTitle")}
        </h2>
        {campaign.status === "sending" ? (
          <p className="mt-2 text-sm text-foreground/60">
            {t("broadcasts.sendingProgress", {
              done: String(campaign.succeeded + campaign.failed),
              total: String(campaign.targeted),
            })}
          </p>
        ) : null}
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-foreground/10 px-4 py-3">
            <p className="text-xs text-foreground/50">{t("broadcasts.colTargeted")}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{campaign.targeted}</p>
          </div>
          <div className="rounded-xl border border-foreground/10 px-4 py-3">
            <p className="text-xs text-foreground/50">{t("broadcasts.colSucceeded")}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
              {campaign.succeeded}
            </p>
          </div>
          <div className="rounded-xl border border-foreground/10 px-4 py-3">
            <p className="text-xs text-foreground/50">{t("broadcasts.colFailed")}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-red-700 dark:text-red-300">
              {campaign.failed}
            </p>
          </div>
          <div className="rounded-xl border border-foreground/10 px-4 py-3">
            <p className="text-xs text-foreground/50">{t("broadcasts.colRate")}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {successRate(campaign)}
            </p>
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-sm font-medium text-foreground/70">
          {t("broadcasts.filtersTitle")}
        </h2>
        {filterEntries.length === 0 ? (
          <p className="mt-2 text-sm text-foreground/50">{t("broadcasts.filtersEmpty")}</p>
        ) : (
          <dl className="mt-3 divide-y divide-foreground/5 rounded-xl border border-foreground/10">
            {filterEntries.map(([key, value]) => (
              <div
                key={key}
                className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm"
              >
                <dt className="text-foreground/55">{filterLabel(key, t)}</dt>
                <dd className="font-medium tabular-nums">{formatFilterValue(value)}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section>
        <h2 className="text-sm font-medium text-foreground/70">
          {t("broadcasts.errorsTitle")}
        </h2>
        {!campaign.errorSample?.length ? (
          <p className="mt-2 text-sm text-foreground/50">{t("broadcasts.errorsEmpty")}</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border border-foreground/10">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-foreground/10 bg-foreground/[0.03] text-xs uppercase tracking-wide text-foreground/55">
                <tr>
                  <th className="px-3 py-2.5 font-medium">
                    {t("broadcasts.errorGuestId")}
                  </th>
                  <th className="px-3 py-2.5 font-medium">
                    {t("broadcasts.errorMessage")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {campaign.errorSample.map((err, i) => (
                  <tr
                    key={`${err.guestId}-${i}`}
                    className="border-b border-foreground/5 last:border-0"
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-foreground/70">
                      {err.guestId}
                    </td>
                    <td className="px-3 py-2.5 text-foreground/80">{err.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
