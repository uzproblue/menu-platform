"use client";

import { StarIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type {
  LoyaltyReviewListItem,
  LoyaltyReviewsResponse,
  LoyaltyReviewsSummary,
  LoyaltySentReviewRequest,
  LoyaltySentReviewRequestsResponse,
} from "@/lib/loyalty-api/types";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useI18n } from "../i18n-provider";
import {
  ReviewDialog,
  ReviewRatingBadge,
  ReviewStars,
  formatRating,
  formatReviewDate,
} from "./review-details";

const PAGE_SIZE = 20;
const ALL_LOCATIONS = "__all__";

type LocationOption = { id: string; name: string };

function channelLabel(
  channel: string | null,
  t: (key: string) => string,
): string {
  if (channel === "webpush") return t("reviews.requests.channel.webpush");
  if (channel === "whatsapp") return t("reviews.requests.channel.whatsapp");
  if (channel === "telegram") return t("reviews.requests.channel.telegram");
  return channel?.trim() || "—";
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string; error?: string };
    return data.message ?? data.error ?? fallback;
  } catch {
    return fallback;
  }
}

function guestInitials(name: string | null | undefined, phone: string): string {
  const source = name?.trim() || phone;
  const parts = source.split(/\s+/).filter(Boolean);
  const letters =
    parts.length >= 2 ? `${parts[0]![0]}${parts[1]![0]}` : source.replace(/\W/g, "").slice(0, 2);
  return letters.toUpperCase() || "?";
}

const CATEGORY_KEYS = [
  "atmosphere",
  "service",
  "taste",
  "serviceSpeed",
  "serviceGreeting",
  "serviceAttentiveness",
] as const;

function SummaryCard({
  summary,
  loading,
}: {
  summary: LoyaltyReviewsSummary | null;
  loading: boolean;
}) {
  const { t } = useI18n();

  if (loading && !summary) {
    return (
      <Card>
        <CardContent className="grid gap-6 md:grid-cols-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </CardContent>
      </Card>
    );
  }

  const count = summary?.count ?? 0;
  const maxBucket = Math.max(1, ...Object.values(summary?.distribution ?? {}));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("reviews.overall")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-8 md:grid-cols-3">
        <div className="flex flex-col items-start justify-center gap-2">
          {summary?.avg != null ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-semibold tabular-nums">
                  {formatRating(summary.avg)}
                </span>
                <span className="text-sm text-foreground/50">/ 5</span>
              </div>
              <ReviewStars value={summary.avg} size={20} />
            </>
          ) : (
            <span className="text-sm text-foreground/60">{t("reviews.noRatingYet")}</span>
          )}
          <span className="text-sm text-foreground/60">
            {t("reviews.basedOn", { count })}
          </span>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground/50">
            {t("reviews.distribution")}
          </h3>
          {([5, 4, 3, 2, 1] as const).map((star) => {
            const n = summary?.distribution[String(star) as "1" | "2" | "3" | "4" | "5"] ?? 0;
            return (
              <div key={star} className="flex items-center gap-2 text-sm">
                <span className="flex w-8 shrink-0 items-center gap-0.5 tabular-nums text-foreground/70">
                  {star}
                  <StarIcon className="size-3 fill-amber-400 text-amber-400" aria-hidden />
                </span>
                <Progress
                  value={(n / maxBucket) * 100}
                  aria-label={t("reviews.starsLabel", { n: star })}
                  className="flex-1"
                />
                <span className="w-8 shrink-0 text-right tabular-nums text-foreground/60">
                  {n}
                </span>
              </div>
            );
          })}
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground/50">
            {t("reviews.categories")}
          </h3>
          {CATEGORY_KEYS.map((key) => {
            const value = summary?.categories[key] ?? null;
            if (value == null) return null;
            return (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-foreground/80">{t(`reviews.cat.${key}`)}</span>
                  <span className="font-medium tabular-nums">{formatRating(value)}</span>
                </div>
                <Progress value={(value / 5) * 100} aria-label={t(`reviews.cat.${key}`)} />
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

export function LoyaltyReviewsClient() {
  const { t, locale } = useI18n();
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [locationId, setLocationId] = useState<string>(ALL_LOCATIONS);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const [summary, setSummary] = useState<LoyaltyReviewsSummary | null>(null);
  const [reviews, setReviews] = useState<LoyaltyReviewListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<LoyaltyReviewListItem | null>(null);
  const requestSeq = useRef(0);

  const [sentRequests, setSentRequests] = useState<LoyaltySentReviewRequest[]>([]);
  const [sentTotal, setSentTotal] = useState(0);
  const [sentLoading, setSentLoading] = useState(true);
  const [sentLoadingMore, setSentLoadingMore] = useState(false);
  const [sentError, setSentError] = useState<string | null>(null);
  const sentRequestSeq = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/settings/locations", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const payload = (await res.json()) as {
          locations?: Array<{ id: string; name: string }>;
        };
        if (!cancelled) {
          setLocations(
            (payload.locations ?? []).map((location) => ({
              id: location.id,
              name: location.name,
            })),
          );
        }
      } catch {
        // The filter simply stays empty; reviews still load.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const locationNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const location of locations) map.set(location.id, location.name);
    return map;
  }, [locations]);

  const locationItems = useMemo(
    () => [
      { value: ALL_LOCATIONS, label: t("reviews.filters.allLocations") },
      ...locations.map((location) => ({ value: location.id, label: location.name })),
    ],
    [locations, t],
  );

  const filterParams = useCallback(
    (offset: number) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
      if (locationId !== ALL_LOCATIONS) params.set("locationId", locationId);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      return params;
    },
    [from, locationId, to],
  );

  const load = useCallback(
    async (offset: number) => {
      const seq = ++requestSeq.current;
      const append = offset > 0;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/settings/loyalty/reviews?${filterParams(offset).toString()}`, {
          cache: "no-store",
        });
        if (seq !== requestSeq.current) return;
        if (!res.ok) {
          setError(await readErrorMessage(res, t("reviews.loadFailed")));
          return;
        }
        const data = (await res.json()) as LoyaltyReviewsResponse;
        if (seq !== requestSeq.current) return;
        setSummary(data.summary);
        setTotal(data.total);
        setReviews((prev) => (append ? [...prev, ...data.reviews] : data.reviews));
      } catch {
        if (seq === requestSeq.current) setError(t("reviews.loadFailed"));
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [filterParams, t],
  );

  const loadSent = useCallback(
    async (offset: number) => {
      const seq = ++sentRequestSeq.current;
      const append = offset > 0;
      if (append) setSentLoadingMore(true);
      else setSentLoading(true);
      setSentError(null);
      try {
        const res = await fetch(
          `/api/settings/loyalty/review-requests/sent?${filterParams(offset).toString()}`,
          { cache: "no-store" },
        );
        if (seq !== sentRequestSeq.current) return;
        if (!res.ok) {
          setSentError(await readErrorMessage(res, t("reviews.requests.loadFailed")));
          return;
        }
        const data = (await res.json()) as LoyaltySentReviewRequestsResponse;
        if (seq !== sentRequestSeq.current) return;
        setSentTotal(data.total);
        setSentRequests((prev) => (append ? [...prev, ...data.requests] : data.requests));
      } catch {
        if (seq === sentRequestSeq.current) setSentError(t("reviews.requests.loadFailed"));
      } finally {
        if (seq === sentRequestSeq.current) {
          setSentLoading(false);
          setSentLoadingMore(false);
        }
      }
    },
    [filterParams, t],
  );

  useEffect(() => {
    void load(0);
  }, [load]);

  useEffect(() => {
    void loadSent(0);
  }, [loadSent]);

  const filtersActive = locationId !== ALL_LOCATIONS || from !== "" || to !== "";

  function onRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, review: LoyaltyReviewListItem) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setSelected(review);
    }
  }

  return (
    <div className="space-y-6">
      <SummaryCard summary={summary} loading={loading} />

      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label>{t("reviews.filters.location")}</Label>
          <Select
            value={locationId}
            items={locationItems}
            onValueChange={(value) => setLocationId(value ?? ALL_LOCATIONS)}
          >
            <SelectTrigger className="min-w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {locationItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reviews-from">{t("reviews.filters.from")}</Label>
          <Input
            id="reviews-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => setFrom(event.target.value)}
            className="w-40"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reviews-to">{t("reviews.filters.to")}</Label>
          <Input
            id="reviews-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
            className="w-40"
          />
        </div>
        {filtersActive ? (
          <Button
            variant="ghost"
            onClick={() => {
              setLocationId(ALL_LOCATIONS);
              setFrom("");
              setTo("");
            }}
          >
            {t("reviews.filters.reset")}
          </Button>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-foreground/10">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("reviews.table.guest")}</TableHead>
              <TableHead>{t("reviews.table.rating")}</TableHead>
              <TableHead>{t("reviews.table.type")}</TableHead>
              <TableHead className="hidden sm:table-cell">{t("reviews.table.location")}</TableHead>
              <TableHead className="text-right">{t("reviews.table.date")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && reviews.length === 0
              ? Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={`skeleton-${i}`}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Skeleton className="size-8 rounded-full" />
                        <Skeleton className="h-4 w-32" />
                      </div>
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-5 w-14" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-5 w-16" />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Skeleton className="h-4 w-24" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="ml-auto h-4 w-24" />
                    </TableCell>
                  </TableRow>
                ))
              : null}
            {!loading && reviews.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-sm text-foreground/60">
                  {filtersActive ? t("reviews.emptyFiltered") : t("reviews.empty")}
                </TableCell>
              </TableRow>
            ) : null}
            {reviews.map((review) => (
              <TableRow
                key={review.id}
                tabIndex={0}
                role="button"
                className="cursor-pointer focus-visible:bg-muted/50 focus-visible:outline-none"
                onClick={() => setSelected(review)}
                onKeyDown={(event) => onRowKeyDown(event, review)}
              >
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    <Avatar>
                      <AvatarFallback>
                        {guestInitials(review.guest.name, review.guest.phoneE164)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="font-medium">
                      {review.guest.name?.trim() || review.guest.phoneE164}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <ReviewRatingBadge value={review.avg} />
                </TableCell>
                <TableCell>
                  <Badge variant={review.kind === "general" ? "outline" : "secondary"}>
                    {review.kind === "general"
                      ? t("reviews.kind.general")
                      : t("reviews.kind.visit")}
                  </Badge>
                </TableCell>
                <TableCell className="hidden text-foreground/70 sm:table-cell">
                  {locationNames.get(review.locationId) ?? review.locationId}
                </TableCell>
                <TableCell className="text-right text-foreground/70">
                  {formatReviewDate(review.createdAt, locale)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {reviews.length > 0 ? (
        <div className="flex flex-col items-center gap-2">
          <p className="text-xs text-foreground/50">
            {t("reviews.shown", { shown: reviews.length, total })}
          </p>
          {reviews.length < total ? (
            <Button variant="outline" disabled={loadingMore} onClick={() => void load(reviews.length)}>
              {loadingMore ? t("reviews.loadingMore") : t("reviews.loadMore")}
            </Button>
          ) : null}
        </div>
      ) : null}

      <section className="space-y-4 pt-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{t("reviews.requests.title")}</h2>
          <p className="mt-1 text-sm text-foreground/60">{t("reviews.requests.subtitle")}</p>
        </div>

        {sentError ? (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
            {sentError}
          </p>
        ) : null}

        <div className="overflow-hidden rounded-xl border border-foreground/10">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("reviews.requests.table.guest")}</TableHead>
                <TableHead>{t("reviews.requests.table.channel")}</TableHead>
                <TableHead>{t("reviews.requests.table.status")}</TableHead>
                <TableHead className="hidden sm:table-cell">
                  {t("reviews.requests.table.location")}
                </TableHead>
                <TableHead className="text-right">{t("reviews.requests.table.date")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sentLoading && sentRequests.length === 0
                ? Array.from({ length: 4 }).map((_, i) => (
                    <TableRow key={`sent-skeleton-${i}`}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Skeleton className="size-8 rounded-full" />
                          <Skeleton className="h-4 w-32" />
                        </div>
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-20" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-20" />
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Skeleton className="h-4 w-24" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="ml-auto h-4 w-24" />
                      </TableCell>
                    </TableRow>
                  ))
                : null}
              {!sentLoading && sentRequests.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-foreground/60">
                    {filtersActive
                      ? t("reviews.requests.emptyFiltered")
                      : t("reviews.requests.empty")}
                  </TableCell>
                </TableRow>
              ) : null}
              {sentRequests.map((request) => (
                <TableRow key={request.id}>
                  <TableCell>
                    <Link
                      href={`/loyalty/members?guest=${encodeURIComponent(request.guest.id)}`}
                      className="flex items-center gap-2.5 font-medium hover:underline"
                    >
                      <Avatar>
                        <AvatarFallback>
                          {guestInitials(request.guest.name, request.guest.phoneE164)}
                        </AvatarFallback>
                      </Avatar>
                      <span>{request.guest.name?.trim() || request.guest.phoneE164}</span>
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{channelLabel(request.channel, t)}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={request.reviewed ? "secondary" : "outline"}>
                      {request.reviewed
                        ? t("reviews.requests.status.reviewed")
                        : t("reviews.requests.status.awaiting")}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-foreground/70 sm:table-cell">
                    {locationNames.get(request.locationId) ?? request.locationId}
                  </TableCell>
                  <TableCell className="text-right text-foreground/70">
                    {formatReviewDate(request.createdAt, locale)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {sentRequests.length > 0 ? (
          <div className="flex flex-col items-center gap-2">
            <p className="text-xs text-foreground/50">
              {t("reviews.requests.shown", {
                shown: sentRequests.length,
                total: sentTotal,
              })}
            </p>
            {sentRequests.length < sentTotal ? (
              <Button
                variant="outline"
                disabled={sentLoadingMore}
                onClick={() => void loadSent(sentRequests.length)}
              >
                {sentLoadingMore
                  ? t("reviews.requests.loadingMore")
                  : t("reviews.requests.loadMore")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>

      <ReviewDialog
        review={selected}
        locationName={selected ? locationNames.get(selected.locationId) : null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </div>
  );
}
