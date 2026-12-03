"use client";

import Link from "next/link";
import { StarIcon } from "lucide-react";
import type { LoyaltyOrderReview, LoyaltyReviewListItem } from "@/lib/loyalty-api/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { useI18n } from "../i18n-provider";

export function formatRating(value: number): string {
  return value.toFixed(1);
}

export function formatReviewDate(value: string | null | undefined, locale: string): string {
  if (!value) return "—";
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return "—";
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

/** Five stars with fractional fill (e.g. 4.3 fills the fifth star by 30%). */
export function ReviewStars({
  value,
  className,
  size = 16,
}: {
  value: number;
  className?: string;
  size?: number;
}) {
  const clamped = Math.max(0, Math.min(5, value));
  return (
    <span
      className={cn("inline-flex items-center gap-0.5", className)}
      role="img"
      aria-label={`${formatRating(clamped)} / 5`}
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, clamped - i));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <StarIcon
              className="absolute inset-0 text-foreground/20"
              style={{ width: size, height: size }}
              aria-hidden
            />
            <span
              className="absolute inset-0 overflow-hidden"
              style={{ width: `${fill * 100}%` }}
            >
              <StarIcon
                className="fill-amber-400 text-amber-400"
                style={{ width: size, height: size, maxWidth: "none" }}
                aria-hidden
              />
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** Compact "★ 4.7" badge used in tables and order rows. */
export function ReviewRatingBadge({
  value,
  className,
  title,
}: {
  value: number;
  className?: string;
  title?: string;
}) {
  return (
    <Badge variant="secondary" className={cn("tabular-nums", className)} title={title}>
      <StarIcon className="fill-amber-400 text-amber-400" aria-hidden />
      {formatRating(value)}
    </Badge>
  );
}

function RatingRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-foreground/80">{label}</span>
      <span className="flex items-center gap-2">
        <ReviewStars value={value} size={14} />
        <span className="w-6 text-right font-medium tabular-nums">{value}</span>
      </span>
    </div>
  );
}

function verdictVariant(verdict: string): "default" | "secondary" | "destructive" {
  if (verdict === "again") return "default";
  if (verdict === "not_mine") return "destructive";
  return "secondary";
}

/**
 * Full review body, shared by the Reviews page dialog and the member modal.
 * `showVisit` renders the visit block (date, location, table, waiter); the member
 * modal hides it because the order row already shows those details.
 */
export function ReviewDetails({
  review,
  locationName,
  showVisit = true,
}: {
  review: LoyaltyOrderReview;
  locationName?: string | null;
  showVisit?: boolean;
}) {
  const { t, locale } = useI18n();
  const hasServiceDetails =
    review.serviceSpeed != null ||
    review.serviceGreeting != null ||
    review.serviceAttentiveness != null;
  const order = review.order;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-foreground/50">
          {t("reviews.dialog.ratings")}
        </h4>
        <RatingRow label={t("reviews.cat.atmosphere")} value={review.atmosphere} />
        <RatingRow label={t("reviews.cat.service")} value={review.service} />
        <RatingRow label={t("reviews.cat.taste")} value={review.taste} />
      </div>

      {hasServiceDetails ? (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-foreground/50">
            {t("reviews.dialog.serviceDetails")}
          </h4>
          {review.serviceSpeed != null ? (
            <RatingRow label={t("reviews.cat.serviceSpeed")} value={review.serviceSpeed} />
          ) : null}
          {review.serviceGreeting != null ? (
            <RatingRow label={t("reviews.cat.serviceGreeting")} value={review.serviceGreeting} />
          ) : null}
          {review.serviceAttentiveness != null ? (
            <RatingRow
              label={t("reviews.cat.serviceAttentiveness")}
              value={review.serviceAttentiveness}
            />
          ) : null}
        </div>
      ) : null}

      {showVisit ? (
        <>
          <Separator />
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-foreground/50">
              {t("reviews.dialog.visit")}
            </h4>
            {review.kind === "general" ? (
              <p className="text-sm text-foreground/60">{t("reviews.dialog.generalHint")}</p>
            ) : null}
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-foreground/60">{t("reviews.dialog.date")}</dt>
              <dd>{formatReviewDate(order?.occurredAt ?? review.createdAt, locale)}</dd>
              <dt className="text-foreground/60">{t("reviews.dialog.location")}</dt>
              <dd>{locationName?.trim() || review.locationId}</dd>
              {typeof order?.tableNumber === "number" ? (
                <>
                  <dt className="text-foreground/60">{t("reviews.dialog.table")}</dt>
                  <dd>{order.tableNumber}</dd>
                </>
              ) : null}
              {order?.waiterName?.trim() ? (
                <>
                  <dt className="text-foreground/60">{t("reviews.dialog.waiter")}</dt>
                  <dd>{order.waiterName.trim()}</dd>
                </>
              ) : null}
            </dl>
            {!order && review.kind !== "general" ? (
              <p className="text-sm text-foreground/60">{t("reviews.dialog.noOrder")}</p>
            ) : null}
          </div>
        </>
      ) : null}

      {review.kind !== "general" || review.dishes.length > 0 ? (
        <>
          <Separator />
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-foreground/50">
              {t("reviews.dialog.dishes")}
            </h4>
            {review.dishes.length === 0 ? (
              <p className="text-sm text-foreground/60">{t("reviews.dialog.noDishes")}</p>
            ) : (
              <ul className="space-y-2">
                {review.dishes.map((dish) => (
                  <li
                    key={dish.productId}
                    className="space-y-1.5 rounded-lg border border-foreground/10 bg-foreground/[0.02] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        {dish.productName?.trim() || dish.productId}
                      </span>
                      <Badge variant={verdictVariant(dish.verdict)}>
                        {t(`reviews.verdict.${dish.verdict}`)}
                      </Badge>
                    </div>
                    {dish.chips.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {dish.chips.map((chip) => (
                          <Badge key={chip} variant="outline">
                            {t(`reviews.chip.${chip}`)}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function ReviewDialog({
  review,
  locationName,
  onOpenChange,
}: {
  review: LoyaltyReviewListItem | null;
  locationName?: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, locale } = useI18n();

  return (
    <Dialog open={review != null} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-0 p-0 sm:max-w-lg">
        {review ? (
          <>
            <DialogHeader className="gap-1 p-4 pr-12">
              <DialogTitle className="flex flex-wrap items-center gap-2 text-base">
                <span>{review.guest.name?.trim() || review.guest.phoneE164}</span>
                <ReviewRatingBadge value={review.avg} />
                <Badge variant="outline">
                  {review.kind === "general"
                    ? t("reviews.kind.general")
                    : t("reviews.kind.visit")}
                </Badge>
              </DialogTitle>
              <DialogDescription>
                {review.guest.phoneE164} · {formatReviewDate(review.createdAt, locale)}
              </DialogDescription>
            </DialogHeader>
            <Separator />
            <ScrollArea className="min-h-0 flex-1">
              <div className="p-4">
                <ReviewDetails review={review} locationName={locationName} />
              </div>
            </ScrollArea>
            <Separator />
            <div className="flex justify-end p-3">
              <Button
                variant="outline"
                nativeButton={false}
                render={
                  <Link href={`/loyalty/members?guest=${encodeURIComponent(review.guest.id)}`} />
                }
              >
                {t("reviews.dialog.openMember")}
              </Button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
