"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { FilterIcon, UsersIcon } from "lucide-react";
import type {
  GuestDetailResponse,
  GuestsListResponse,
  GuestsListSort,
  LoyaltyGuest,
  LoyaltyGuestOrder,
  LoyaltyLedgerEntry,
  LoyaltyOrderReview,
} from "@/lib/loyalty-api/types";
import { buildGuestsListQuery } from "@/lib/loyalty-api/guests-query";
import type { GuestBlastChannel, GuestBlastPreviewResponse } from "@/lib/loyalty-api/guests";
import { formatMinorCurrency, majorToMinor } from "@/lib/currency-minor-units";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useI18n } from "../i18n-provider";
import { ReviewDetails, ReviewRatingBadge, formatReviewDate } from "./review-details";
import {
  LoyaltyMemberBlastModals,
  type BlastSendPayload,
} from "./loyalty-member-blast-modals";

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string; error?: string };
    return data.message ?? data.error ?? fallback;
  } catch {
    return fallback;
  }
}

type StatusFilter = "" | "active" | "blocked";
type MemberTab = "registered" | "legacy" | "everyone";
type VerifiedFilter = "" | "whatsapp" | "telegram" | "any" | "none";
type ChannelFilter =
  | ""
  | "whatsapp"
  | "telegram"
  | "wallet"
  | "webpush"
  | "any"
  | "none";
type TriFilter = "" | "true" | "false";
type WalletPlatformFilter = "" | "apple" | "google";
type AcquisitionSourceFilter = "" | "2gis" | "direct";
type SortOrder = "asc" | "desc";

type AppliedFilters = {
  search: string;
  status: StatusFilter;
  lastVisitedFrom: string;
  lastVisitedTo: string;
  minSpend: string;
  maxSpend: string;
  minVisits: string;
  maxVisits: string;
  minBalance: string;
  maxBalance: string;
  verified: VerifiedFilter;
  channel: ChannelFilter;
  hasWallet: TriFilter;
  hasOrders: TriFilter;
  walletPlatform: WalletPlatformFilter;
  iikoMatched: TriFilter;
  marketingConsent: TriFilter;
  acquisitionSource: AcquisitionSourceFilter;
};

const DEFAULT_FILTERS: AppliedFilters = {
  search: "",
  status: "",
  lastVisitedFrom: "",
  lastVisitedTo: "",
  minSpend: "",
  maxSpend: "",
  minVisits: "",
  maxVisits: "",
  minBalance: "",
  maxBalance: "",
  verified: "",
  channel: "",
  hasWallet: "",
  hasOrders: "",
  walletPlatform: "",
  iikoMatched: "",
  marketingConsent: "",
  acquisitionSource: "",
};

const PAGE_SIZE_OPTIONS = [25, 50] as const;
const BLAST_MAX = 500;
const ANY_VALUE = "__any__";

function parseSpendInput(value: string, currency: string | null): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return majorToMinor(n, currency);
}

function parseNonNegIntInput(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.floor(n);
}

function parseTriBool(value: TriFilter): boolean | undefined {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

function formatVisitDate(value: string | null | undefined, neverLabel: string, locale: string): string {
  if (!value) return neverLabel;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return neverLabel;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(ms));
}

function statusBadgeVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "active") return "default";
  if (status === "blocked") return "destructive";
  return "secondary";
}

function SortHeader({
  label,
  field,
  sort,
  order,
  onSort,
  className,
}: {
  label: string;
  field: GuestsListSort;
  sort: GuestsListSort;
  order: SortOrder;
  onSort: (field: GuestsListSort) => void;
  className?: string;
}) {
  const active = sort === field;
  return (
    <TableHead className={className} scope="col">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onSort(field)}
        className="-ml-2 h-8 gap-1 px-2 uppercase tracking-wider text-foreground/60 hover:text-foreground"
      >
        {label}
        <span className="text-[10px] opacity-70" aria-hidden>
          {active ? (order === "asc" ? "▲" : "▼") : "↕"}
        </span>
      </Button>
    </TableHead>
  );
}

function selectValue(value: string): string {
  return value || ANY_VALUE;
}

function fromSelectValue<T extends string>(value: string | null | undefined, fallback: T): T {
  if (!value || value === ANY_VALUE) return fallback;
  return value as T;
}

export function LoyaltyMembersClient({ isOwner = false }: { isOwner?: boolean }) {
  const { t, locale } = useI18n();
  const [guests, setGuests] = useState<LoyaltyGuest[]>([]);
  const [total, setTotal] = useState(0);
  const [currency, setCurrency] = useState<string | null>(null);
  const [earnConfigured, setEarnConfigured] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<(typeof PAGE_SIZE_OPTIONS)[number]>(25);
  const [tab, setTab] = useState<MemberTab>("registered");
  const [sort, setSort] = useState<GuestsListSort>("createdAt");
  const [order, setOrder] = useState<SortOrder>("desc");

  const [query, setQuery] = useState("");
  const [statusDraft, setStatusDraft] = useState<StatusFilter>("");
  const [lastVisitedFromDraft, setLastVisitedFromDraft] = useState("");
  const [lastVisitedToDraft, setLastVisitedToDraft] = useState("");
  const [minSpendDraft, setMinSpendDraft] = useState("");
  const [maxSpendDraft, setMaxSpendDraft] = useState("");
  const [minVisitsDraft, setMinVisitsDraft] = useState("");
  const [maxVisitsDraft, setMaxVisitsDraft] = useState("");
  const [minBalanceDraft, setMinBalanceDraft] = useState("");
  const [maxBalanceDraft, setMaxBalanceDraft] = useState("");
  const [verifiedDraft, setVerifiedDraft] = useState<VerifiedFilter>("");
  const [channelDraft, setChannelDraft] = useState<ChannelFilter>("");
  const [hasWalletDraft, setHasWalletDraft] = useState<TriFilter>("");
  const [hasOrdersDraft, setHasOrdersDraft] = useState<TriFilter>("");
  const [walletPlatformDraft, setWalletPlatformDraft] =
    useState<WalletPlatformFilter>("");
  const [iikoMatchedDraft, setIikoMatchedDraft] = useState<TriFilter>("");
  const [marketingDraft, setMarketingDraft] = useState<TriFilter>("");
  const [acquisitionSourceDraft, setAcquisitionSourceDraft] =
    useState<AcquisitionSourceFilter>("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [applied, setApplied] = useState<AppliedFilters>(DEFAULT_FILTERS);

  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [selected, setSelected] = useState<LoyaltyGuest | null>(null);
  const [transactions, setTransactions] = useState<LoyaltyLedgerEntry[]>([]);
  const [orders, setOrders] = useState<LoyaltyGuestOrder[]>([]);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [generalReviews, setGeneralReviews] = useState<LoyaltyOrderReview[]>([]);
  const [expandedGeneralReviewId, setExpandedGeneralReviewId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [pointsInput, setPointsInput] = useState("10");
  const [noteInput, setNoteInput] = useState("");
  const [mutating, setMutating] = useState(false);
  const mutationAttempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const [reviewRequestSendingId, setReviewRequestSendingId] = useState<string | null>(null);
  const [reviewRequestNotice, setReviewRequestNotice] = useState<{
    orderId: string;
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [selectAllCap, setSelectAllCap] = useState(100);
  const [selectingAll, setSelectingAll] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [composeChannel, setComposeChannel] = useState<GuestBlastChannel | null>(null);
  const [blastPreview, setBlastPreview] = useState<GuestBlastPreviewResponse | null>(null);
  const [blastPreviewLoading, setBlastPreviewLoading] = useState(false);
  const [blastPreviewError, setBlastPreviewError] = useState<string | null>(null);
  const [blastSending, setBlastSending] = useState(false);
  const [blastError, setBlastError] = useState<string | null>(null);
  const [blastResult, setBlastResult] = useState<{
    targeted: number;
    succeeded: number;
    failed: number;
    campaignId?: string;
    status?: string;
  } | null>(null);
  const [blastProgress, setBlastProgress] = useState<{
    campaignId: string;
    targeted: number;
    succeeded: number;
    failed: number;
    status: string;
  } | null>(null);

  const totalPages = Math.max(1, Math.ceil(total / limit) || 1);
  const hasActiveFilters = useMemo(() => {
    return Object.entries(applied).some(([, value]) => String(value).trim() !== "");
  }, [applied]);

  const activeFilterCount = useMemo(() => {
    return Object.entries(applied).filter(([key, value]) => {
      if (key === "search" || key === "status") return false;
      return String(value).trim() !== "";
    }).length;
  }, [applied]);

  const statusItems = useMemo(
    () => [
      { value: ANY_VALUE, label: t("loyalty.statusAll") },
      { value: "active", label: t("loyalty.statusActive") },
      { value: "blocked", label: t("loyalty.statusBlocked") },
    ],
    [t],
  );

  const verifiedItems = useMemo(
    () => [
      { value: ANY_VALUE, label: t("loyalty.filterAny") },
      { value: "whatsapp", label: t("loyalty.verifyWhatsapp") },
      { value: "telegram", label: t("loyalty.verifyTelegram") },
      { value: "any", label: t("loyalty.verifyAny") },
      { value: "none", label: t("loyalty.verifyNone") },
    ],
    [t],
  );

  const channelItems = useMemo(
    () => [
      { value: ANY_VALUE, label: t("loyalty.filterAny") },
      { value: "whatsapp", label: t("loyalty.channelWhatsapp") },
      { value: "telegram", label: t("loyalty.channelTelegram") },
      { value: "wallet", label: t("loyalty.channelWallet") },
      { value: "webpush", label: t("loyalty.channelWebpush") },
      { value: "any", label: t("loyalty.channelAny") },
      { value: "none", label: t("loyalty.channelsNone") },
    ],
    [t],
  );

  const triItems = useMemo(
    () => [
      { value: ANY_VALUE, label: t("loyalty.filterAny") },
      { value: "true", label: t("loyalty.filterYes") },
      { value: "false", label: t("loyalty.filterNo") },
    ],
    [t],
  );

  const walletPlatformItems = useMemo(
    () => [
      { value: ANY_VALUE, label: t("loyalty.filterAny") },
      { value: "apple", label: t("loyalty.membersWalletApple") },
      { value: "google", label: t("loyalty.membersWalletGoogle") },
    ],
    [t],
  );

  const acquisitionItems = useMemo(
    () => [
      { value: ANY_VALUE, label: t("loyalty.acquisitionSourceAll") },
      { value: "2gis", label: t("loyalty.acquisitionSource2gis") },
      { value: "direct", label: t("loyalty.acquisitionSourceDirect") },
    ],
    [t],
  );

  const pageSizeItems = useMemo(
    () => PAGE_SIZE_OPTIONS.map((size) => ({ value: String(size), label: String(size) })),
    [],
  );

  const listParams = useCallback(
    (overrides?: { page?: number; limit?: number }) =>
      buildGuestsListQuery({
        q: applied.search || undefined,
        status: applied.status || undefined,
        isLegacy: tab === "registered" ? false : tab === "legacy" ? true : undefined,
        lastVisitedFrom: applied.lastVisitedFrom || undefined,
        lastVisitedTo: applied.lastVisitedTo || undefined,
        minSpend: parseSpendInput(applied.minSpend, currency),
        maxSpend: parseSpendInput(applied.maxSpend, currency),
        minVisits: parseNonNegIntInput(applied.minVisits),
        maxVisits: parseNonNegIntInput(applied.maxVisits),
        minBalance: parseNonNegIntInput(applied.minBalance),
        maxBalance: parseNonNegIntInput(applied.maxBalance),
        verified: applied.verified || undefined,
        channel: applied.channel || undefined,
        hasWallet: parseTriBool(applied.hasWallet),
        hasOrders: parseTriBool(applied.hasOrders),
        walletPlatform: applied.walletPlatform || undefined,
        iikoMatched: parseTriBool(applied.iikoMatched),
        marketingConsent: parseTriBool(applied.marketingConsent),
        acquisitionSource: applied.acquisitionSource || undefined,
        page: overrides?.page ?? page,
        limit: overrides?.limit ?? limit,
        sort,
        order,
      }),
    [applied, currency, limit, order, page, sort, tab],
  );

  const loadGuests = useCallback(async () => {
    setListError(null);
    const params = listParams();
    const res = await fetch(`/api/settings/loyalty/guests${params}`, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(await readErrorMessage(res, t("loyalty.errLoadMembers")));
    }
    const data = (await res.json()) as GuestsListResponse;
    setGuests(data.guests ?? []);
    setTotal(typeof data.total === "number" ? data.total : 0);
    setCurrency(data.currency?.trim() || null);
    setEarnConfigured(data.earnConfigured !== false);
  }, [listParams, t]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        await loadGuests();
      } catch (e) {
        setListError(e instanceof Error ? e.message : t("loyalty.errLoadMembers"));
      } finally {
        setLoading(false);
      }
    })();
  }, [loadGuests, t]);

  useEffect(() => {
    const onContextChanged = () => {
      setSelected(null);
      setTransactions([]);
      setOrders([]);
      setDetailError(null);
      setMutationError(null);
      mutationAttempt.current = null;
      setApplied(DEFAULT_FILTERS);
      setQuery("");
      setStatusDraft("");
      setLastVisitedFromDraft("");
      setLastVisitedToDraft("");
      setMinSpendDraft("");
      setMaxSpendDraft("");
      setMinVisitsDraft("");
      setMaxVisitsDraft("");
      setMinBalanceDraft("");
      setMaxBalanceDraft("");
      setVerifiedDraft("");
      setChannelDraft("");
      setHasWalletDraft("");
      setHasOrdersDraft("");
      setWalletPlatformDraft("");
      setIikoMatchedDraft("");
      setMarketingDraft("");
      setAcquisitionSourceDraft("");
      setCheckedIds(new Set());
      setPickerOpen(false);
      setComposeChannel(null);
      setBlastPreview(null);
      setBlastResult(null);
      setBlastError(null);
      setPage(1);
    };
    window.addEventListener("restaurant-context-changed", onContextChanged);
    return () => window.removeEventListener("restaurant-context-changed", onContextChanged);
  }, []);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    setCheckedIds(new Set());
    setBlastResult(null);
  }, [tab, applied, page, limit, sort, order]);

  const closeMember = useCallback(() => {
    setSelected(null);
    setTransactions([]);
    setOrders([]);
    setExpandedOrderId(null);
    setGeneralReviews([]);
    setExpandedGeneralReviewId(null);
    setDetailError(null);
    setMutationError(null);
  }, []);

  function applyFilters(next: AppliedFilters) {
    setApplied(next);
    setPage(1);
  }

  function collectDraftFilters(): AppliedFilters {
    return {
      search: query,
      status: statusDraft,
      lastVisitedFrom: lastVisitedFromDraft,
      lastVisitedTo: lastVisitedToDraft,
      minSpend: minSpendDraft,
      maxSpend: maxSpendDraft,
      minVisits: minVisitsDraft,
      maxVisits: maxVisitsDraft,
      minBalance: minBalanceDraft,
      maxBalance: maxBalanceDraft,
      verified: verifiedDraft,
      channel: channelDraft,
      hasWallet: hasWalletDraft,
      hasOrders: hasOrdersDraft,
      walletPlatform: walletPlatformDraft,
      iikoMatched: iikoMatchedDraft,
      marketingConsent: marketingDraft,
      acquisitionSource: acquisitionSourceDraft,
    };
  }

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    applyFilters(collectDraftFilters());
  }

  function applyFiltersFromSheet() {
    applyFilters(collectDraftFilters());
    setFiltersOpen(false);
  }

  function resetFilters() {
    setQuery("");
    setStatusDraft("");
    setLastVisitedFromDraft("");
    setLastVisitedToDraft("");
    setMinSpendDraft("");
    setMaxSpendDraft("");
    setMinVisitsDraft("");
    setMaxVisitsDraft("");
    setMinBalanceDraft("");
    setMaxBalanceDraft("");
    setVerifiedDraft("");
    setChannelDraft("");
    setHasWalletDraft("");
    setHasOrdersDraft("");
    setWalletPlatformDraft("");
    setIikoMatchedDraft("");
    setMarketingDraft("");
    setAcquisitionSourceDraft("");
    applyFilters(DEFAULT_FILTERS);
  }

  function switchTab(next: MemberTab) {
    setTab(next);
    setPage(1);
    setSelected(null);
  }

  function onSort(field: GuestsListSort) {
    if (sort === field) {
      setOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSort(field);
      setOrder(field === "name" || field === "phoneE164" ? "asc" : "desc");
    }
    setPage(1);
  }

  function toggleChecked(guestId: string, checked: boolean) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(guestId);
      else next.delete(guestId);
      return next;
    });
  }

  function togglePageChecked(checked: boolean) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      for (const g of guests) {
        if (checked) next.add(g.id);
        else next.delete(g.id);
      }
      return next;
    });
  }

  async function selectAllMatching() {
    const cap = Math.min(BLAST_MAX, Math.max(1, Math.floor(selectAllCap) || 1));
    setSelectingAll(true);
    setListError(null);
    try {
      const params = listParams({ page: 1, limit: cap });
      const res = await fetch(`/api/settings/loyalty/guests${params}`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, t("loyalty.errLoadMembers")));
      }
      const data = (await res.json()) as GuestsListResponse;
      setCheckedIds(new Set((data.guests ?? []).map((g) => g.id)));
    } catch (e) {
      setListError(e instanceof Error ? e.message : t("loyalty.errLoadMembers"));
    } finally {
      setSelectingAll(false);
    }
  }

  async function openGuest(guest: LoyaltyGuest) {
    setSelected(guest);
    setDetailError(null);
    setMutationError(null);
    setReviewRequestNotice(null);
    setReviewRequestSendingId(null);
    mutationAttempt.current = null;
    setDetailLoading(true);
    setTransactions([]);
    setOrders([]);
    setExpandedOrderId(null);
    setGeneralReviews([]);
    setExpandedGeneralReviewId(null);
    try {
      const res = await fetch(`/api/settings/loyalty/guests/${encodeURIComponent(guest.id)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, t("loyalty.errLoadMember")));
      }
      const data = (await res.json()) as GuestDetailResponse;
      setSelected(data.guest);
      setTransactions(data.recentTransactions ?? []);
      setOrders(data.orders ?? []);
      setGeneralReviews(data.generalReviews ?? []);
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : t("loyalty.errLoadMember"));
    } finally {
      setDetailLoading(false);
    }
  }

  const openGuestRef = useRef(openGuest);
  openGuestRef.current = openGuest;
  useEffect(() => {
    const guestId = new URLSearchParams(window.location.search).get("guest")?.trim();
    if (!guestId) return;
    void openGuestRef.current({
      id: guestId,
      restaurantId: "",
      phoneE164: "",
      name: "",
      balance: 0,
      status: "active",
      marketingConsent: false,
      consentVersion: "",
      lastVisitedAt: null,
      lifetimeSpendMinor: 0,
      createdAt: null,
      updatedAt: null,
    });
  }, []);

  async function mutatePoints(kind: "earn" | "redeem" | "adjust") {
    if (!selected) return;
    const points = Number(pointsInput);
    if (!Number.isFinite(points) || points === 0) return;
    const note = noteInput.trim();
    const fingerprint = JSON.stringify([selected.id, kind, points, note]);
    if (mutationAttempt.current?.fingerprint !== fingerprint) {
      mutationAttempt.current = {
        fingerprint,
        key: globalThis.crypto.randomUUID(),
      };
    }
    setMutating(true);
    setMutationError(null);
    try {
      const res = await fetch(
        `/api/settings/loyalty/guests/${encodeURIComponent(selected.id)}/points`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind,
            points,
            note: note || undefined,
            idempotencyKey: mutationAttempt.current.key,
          }),
        },
      );
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, t("loyalty.errAdjustPoints")));
      }
      const data = (await res.json()) as { balance: number };
      mutationAttempt.current = null;
      setSelected({ ...selected, balance: data.balance });
      await loadGuests().catch((e: unknown) => {
        setListError(e instanceof Error ? e.message : t("loyalty.errLoadMembers"));
      });
      await openGuest({ ...selected, balance: data.balance });
    } catch (e) {
      setMutationError(e instanceof Error ? e.message : t("loyalty.errAdjustPoints"));
    } finally {
      setMutating(false);
    }
  }

  async function sendReviewRequest(order: LoyaltyGuestOrder) {
    if (!selected || !isOwner) return;
    setReviewRequestSendingId(order.id);
    setReviewRequestNotice(null);
    try {
      const res = await fetch(
        `/api/settings/loyalty/guests/${encodeURIComponent(selected.id)}/review-request`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ externalOrderId: order.externalOrderId }),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        channel?: string;
        message?: string;
        error?: string;
        reason?: string;
      } | null;
      if (!res.ok || data?.ok === false) {
        throw new Error(
          data?.message ??
            data?.reason ??
            data?.error ??
            t("loyalty.reviewRequestSendFailed"),
        );
      }
      setReviewRequestNotice({
        orderId: order.id,
        kind: "ok",
        text: t("loyalty.reviewRequestSent", {
          channel: data?.channel ?? "—",
        }),
      });
    } catch (e) {
      setReviewRequestNotice({
        orderId: order.id,
        kind: "error",
        text: e instanceof Error ? e.message : t("loyalty.reviewRequestSendFailed"),
      });
    } finally {
      setReviewRequestSendingId(null);
    }
  }

  async function loadBlastPreview(guestIds: string[]) {
    setBlastPreviewLoading(true);
    setBlastPreviewError(null);
    try {
      const res = await fetch("/api/settings/loyalty/guests/blasts/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestIds }),
      });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, t("loyalty.blastPreviewFailed")));
      }
      const data = (await res.json()) as GuestBlastPreviewResponse;
      setBlastPreview(data);
    } catch (e) {
      setBlastPreview(null);
      setBlastPreviewError(
        e instanceof Error ? e.message : t("loyalty.blastPreviewFailed"),
      );
    } finally {
      setBlastPreviewLoading(false);
    }
  }

  async function sendGuestBlast(payload: BlastSendPayload) {
    const guestIds = [...checkedIds];
    if (guestIds.length === 0) return;
    if (payload.channel === "webpush") {
      if (!payload.title?.trim() || !payload.message?.trim()) {
        setBlastError(t("loyalty.webpushFieldsRequired"));
        return;
      }
    } else if (!payload.message?.trim()) {
      setBlastError(t("loyalty.whatsappMessageRequired"));
      return;
    }
    setBlastSending(true);
    setBlastError(null);
    setBlastResult(null);
    try {
      const res = await fetch("/api/settings/loyalty/guests/blasts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: payload.channel,
          guestIds,
          message: payload.message,
          ...(payload.title ? { title: payload.title } : {}),
          ...(payload.url ? { url: payload.url } : {}),
          ...(payload.variants && payload.variants.length > 0
            ? { variants: payload.variants }
            : {}),
        }),
      });
      if (!res.ok) {
        throw new Error(await readErrorMessage(res, t("loyalty.blastSendFailed")));
      }
      const data = (await res.json()) as {
        targeted: number;
        succeeded: number;
        failed: number;
        campaignId?: string;
        status?: string;
      };
      setBlastResult({
        targeted: data.targeted,
        succeeded: data.succeeded,
        failed: data.failed,
        campaignId: data.campaignId,
        status: data.status,
      });
      if (data.campaignId && data.status === "sending") {
        setBlastProgress({
          campaignId: data.campaignId,
          targeted: data.targeted,
          succeeded: data.succeeded,
          failed: data.failed,
          status: data.status,
        });
        setComposeChannel(null);
      }
    } catch (e) {
      setBlastError(e instanceof Error ? e.message : t("loyalty.blastSendFailed"));
    } finally {
      setBlastSending(false);
    }
  }

  useEffect(() => {
    if (!blastProgress || blastProgress.status !== "sending") return;
    const campaignId = blastProgress.campaignId;
    const id = window.setInterval(() => {
      void (async () => {
        try {
          const res = await fetch(
            `/api/settings/loyalty/marketing-campaigns/${encodeURIComponent(campaignId)}`,
          );
          if (!res.ok) return;
          const data = (await res.json()) as {
            campaign?: {
              targeted: number;
              succeeded: number;
              failed: number;
              status: string;
            };
          };
          if (!data.campaign) return;
          setBlastProgress({
            campaignId,
            targeted: data.campaign.targeted,
            succeeded: data.campaign.succeeded,
            failed: data.campaign.failed,
            status: data.campaign.status,
          });
        } catch {
          /* ignore poll errors */
        }
      })();
    }, 4000);
    return () => window.clearInterval(id);
  }, [blastProgress?.campaignId, blastProgress?.status]);

  function statusLabel(status: string): string {
    if (status === "active") return t("loyalty.statusActive");
    if (status === "blocked") return t("loyalty.statusBlocked");
    return status;
  }

  function walletLabel(guest: LoyaltyGuest): string {
    if (!guest.walletInstalledAt) return t("loyalty.walletNone");
    if (guest.walletPlatform === "apple") return t("loyalty.membersWalletApple");
    if (guest.walletPlatform === "google") return t("loyalty.membersWalletGoogle");
    return t("loyalty.walletUnknown");
  }

  function guestChannels(guest: LoyaltyGuest): Array<{
    key: "whatsapp" | "telegram" | "wallet" | "webpush";
    label: string;
  }> {
    const channels = guest.channels;
    const available: Array<{
      key: "whatsapp" | "telegram" | "wallet" | "webpush";
      label: string;
    }> = [];
    // Prefer API-enriched flags; fall back to verify/wallet fields if older API.
    const whatsapp =
      channels?.whatsapp ?? Boolean(guest.whatsappVerifiedAt && guest.phoneE164);
    const telegram = channels?.telegram ?? Boolean(guest.telegramVerifiedAt);
    const wallet = channels?.wallet ?? Boolean(guest.walletInstalledAt);
    const webpush = channels?.webpush ?? false;
    if (whatsapp) {
      available.push({ key: "whatsapp", label: t("loyalty.channelWhatsapp") });
    }
    if (telegram) {
      available.push({ key: "telegram", label: t("loyalty.channelTelegram") });
    }
    if (wallet) {
      available.push({ key: "wallet", label: t("loyalty.channelWallet") });
    }
    if (webpush) {
      available.push({ key: "webpush", label: t("loyalty.channelWebpush") });
    }
    return available;
  }

  function channelBadges(guest: LoyaltyGuest) {
    const available = guestChannels(guest);
    if (available.length === 0) {
      return (
        <span className="text-foreground/45">{t("loyalty.channelsNone")}</span>
      );
    }
    return (
      <span className="inline-flex flex-wrap gap-1">
        {available.map((ch) => (
          <Badge
            key={ch.key}
            variant="secondary"
            className="px-1.5 py-0 text-[10px] font-medium"
          >
            {ch.label}
          </Badge>
        ))}
      </span>
    );
  }

  function acquisitionSourceLabel(source: string | null | undefined): string {
    if (!source?.trim()) return t("loyalty.acquisitionSourceDirect");
    const normalized = source.trim().toLowerCase();
    if (normalized === "2gis") return t("loyalty.acquisitionSource2gis");
    if (normalized === "direct") return t("loyalty.acquisitionSourceDirect");
    return source.trim();
  }

  const pageAllChecked =
    guests.length > 0 && guests.every((g) => checkedIds.has(g.id));
  const pageSomeChecked = guests.some((g) => checkedIds.has(g.id));
  const pageIndeterminate = pageSomeChecked && !pageAllChecked;

  return (
    <div className="flex flex-col gap-4">
      <Tabs
        value={tab}
        onValueChange={(value) => {
          const next = String(value);
          if (next === "registered" || next === "legacy" || next === "everyone") {
            switchTab(next);
          }
        }}
      >
        <TabsList variant="line">
          <TabsTrigger value="registered">{t("loyalty.tabRegistered")}</TabsTrigger>
          <TabsTrigger value="legacy">{t("loyalty.tabLegacy")}</TabsTrigger>
          <TabsTrigger value="everyone">{t("loyalty.tabEveryone")}</TabsTrigger>
        </TabsList>
      </Tabs>

      <form className="flex flex-col gap-3" onSubmit={submitSearch}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("loyalty.searchPlaceholder")}
            className="flex-1"
          />
          <Select
            value={selectValue(statusDraft)}
            items={statusItems}
            onValueChange={(value) => setStatusDraft(fromSelectValue(value, ""))}
          >
            <SelectTrigger className="w-full sm:w-44" aria-label={t("common.status")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {statusItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="submit">{t("loyalty.search")}</Button>
          <Button type="button" variant="outline" onClick={() => setFiltersOpen(true)}>
            <FilterIcon data-icon="inline-start" />
            {t("loyalty.filters")}
            {activeFilterCount > 0 ? (
              <Badge variant="secondary" className="ml-1">
                {activeFilterCount}
              </Badge>
            ) : null}
          </Button>
        </div>
      </form>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{t("loyalty.filters")}</SheetTitle>
            <SheetDescription>{t("loyalty.membersSubtitle")}</SheetDescription>
          </SheetHeader>
          <div className="grid flex-1 gap-3 overflow-y-auto px-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="members-last-from">{t("loyalty.lastVisitedFrom")}</Label>
              <Input
                id="members-last-from"
                type="date"
                value={lastVisitedFromDraft}
                onChange={(e) => setLastVisitedFromDraft(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="members-last-to">{t("loyalty.lastVisitedTo")}</Label>
              <Input
                id="members-last-to"
                type="date"
                value={lastVisitedToDraft}
                onChange={(e) => setLastVisitedToDraft(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="members-min-spend">{t("loyalty.minSpend")}</Label>
              <Input
                id="members-min-spend"
                type="number"
                min={0}
                value={minSpendDraft}
                onChange={(e) => setMinSpendDraft(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="members-max-spend">{t("loyalty.maxSpend")}</Label>
              <Input
                id="members-max-spend"
                type="number"
                min={0}
                value={maxSpendDraft}
                onChange={(e) => setMaxSpendDraft(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="members-min-visits">{t("loyalty.minVisits")}</Label>
              <Input
                id="members-min-visits"
                type="number"
                min={0}
                value={minVisitsDraft}
                onChange={(e) => setMinVisitsDraft(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="members-max-visits">{t("loyalty.maxVisits")}</Label>
              <Input
                id="members-max-visits"
                type="number"
                min={0}
                value={maxVisitsDraft}
                onChange={(e) => setMaxVisitsDraft(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="members-min-balance">{t("loyalty.minBalance")}</Label>
              <Input
                id="members-min-balance"
                type="number"
                min={0}
                value={minBalanceDraft}
                onChange={(e) => setMinBalanceDraft(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="members-max-balance">{t("loyalty.maxBalance")}</Label>
              <Input
                id="members-max-balance"
                type="number"
                min={0}
                value={maxBalanceDraft}
                onChange={(e) => setMaxBalanceDraft(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("loyalty.channelFilter")}</Label>
              <p className="text-xs text-muted-foreground">
                {t("loyalty.channelFilterHint")}
              </p>
              <Select
                value={selectValue(channelDraft)}
                items={channelItems}
                onValueChange={(value) => setChannelDraft(fromSelectValue(value, ""))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {channelItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("loyalty.verifiedFilter")}</Label>
              <Select
                value={selectValue(verifiedDraft)}
                items={verifiedItems}
                onValueChange={(value) => setVerifiedDraft(fromSelectValue(value, ""))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {verifiedItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("loyalty.hasWalletFilter")}</Label>
              <p className="text-xs text-muted-foreground">{t("loyalty.hasWalletFilterHint")}</p>
              <Select
                value={selectValue(hasWalletDraft)}
                items={triItems}
                onValueChange={(value) => setHasWalletDraft(fromSelectValue(value, ""))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {triItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("loyalty.hasOrdersFilter")}</Label>
              <p className="text-xs text-muted-foreground">{t("loyalty.hasOrdersFilterHint")}</p>
              <Select
                value={selectValue(hasOrdersDraft)}
                items={triItems}
                onValueChange={(value) => setHasOrdersDraft(fromSelectValue(value, ""))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {triItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("loyalty.walletPlatformFilter")}</Label>
              <Select
                value={selectValue(walletPlatformDraft)}
                items={walletPlatformItems}
                onValueChange={(value) =>
                  setWalletPlatformDraft(fromSelectValue(value, ""))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {walletPlatformItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("loyalty.iikoMatchedFilter")}</Label>
              <p className="text-xs text-muted-foreground">{t("loyalty.iikoMatchedFilterHint")}</p>
              <Select
                value={selectValue(iikoMatchedDraft)}
                items={triItems}
                onValueChange={(value) => setIikoMatchedDraft(fromSelectValue(value, ""))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {triItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("loyalty.marketingFilter")}</Label>
              <p className="text-xs text-muted-foreground">{t("loyalty.marketingFilterHint")}</p>
              <Select
                value={selectValue(marketingDraft)}
                items={triItems}
                onValueChange={(value) => setMarketingDraft(fromSelectValue(value, ""))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {triItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label>{t("loyalty.acquisitionSourceFilter")}</Label>
              <Select
                value={selectValue(acquisitionSourceDraft)}
                items={acquisitionItems}
                onValueChange={(value) =>
                  setAcquisitionSourceDraft(fromSelectValue(value, ""))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {acquisitionItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <SheetFooter>
            <Button type="button" onClick={applyFiltersFromSheet}>
              {t("loyalty.applyFilters")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                resetFilters();
                setFiltersOpen(false);
              }}
            >
              {t("loyalty.resetFilters")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {listError ? (
        <Alert variant="destructive">
          <AlertDescription>{listError}</AlertDescription>
        </Alert>
      ) : null}

      {!earnConfigured ? (
        <Alert>
          <AlertDescription>
            {t("loyalty.earnNotConfiguredBanner")}{" "}
            <a href="/loyalty/operations" className="font-medium underline">
              {t("loyalty.earnConfigureLink")}
            </a>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-foreground/60">
        <p>{t("loyalty.membersCount", { total: String(total) })}</p>
        <div className="flex items-center gap-2">
          <Label htmlFor="members-page-size" className="text-foreground/60">
            {t("loyalty.pageSize")}
          </Label>
          <Select
            value={String(limit)}
            items={pageSizeItems}
            onValueChange={(value) => {
              const next = Number(value);
              if (next === 25 || next === 50) {
                setLimit(next);
                setPage(1);
              }
            }}
          >
            <SelectTrigger id="members-page-size" size="sm" className="w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {pageSizeItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card size="sm">
        <CardContent className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-foreground/70">
            {t("loyalty.selectedCount", { count: String(checkedIds.size) })}
          </span>
          <div className="flex items-center gap-1.5 text-sm text-foreground/70">
            <Label htmlFor="members-select-cap" className="text-foreground/70">
              {t("loyalty.selectAllCap")}
            </Label>
            <Input
              id="members-select-cap"
              type="number"
              min={1}
              max={BLAST_MAX}
              value={selectAllCap}
              onChange={(e) => setSelectAllCap(Number(e.target.value) || 1)}
              className="h-8 w-16"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={selectingAll || total === 0}
            onClick={() => void selectAllMatching()}
          >
            {selectingAll ? t("loyalty.selectingAll") : t("loyalty.selectAllMatching")}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={checkedIds.size === 0}
            onClick={() => {
              setPickerOpen(true);
              setComposeChannel(null);
              setBlastError(null);
              setBlastResult(null);
              void loadBlastPreview([...checkedIds]);
            }}
          >
            {t("loyalty.messageSelected")}
          </Button>
          {checkedIds.size > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCheckedIds(new Set())}
            >
              {t("loyalty.clearSelection")}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {blastProgress ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-foreground/10 bg-foreground/[0.03] px-4 py-3 text-sm">
          <p>
            {blastProgress.status === "sending"
              ? t("loyalty.blastProgress", {
                  done: String(blastProgress.succeeded + blastProgress.failed),
                  total: String(blastProgress.targeted),
                })
              : t("loyalty.whatsappSendResult", {
                  targeted: String(blastProgress.targeted),
                  succeeded: String(blastProgress.succeeded),
                  failed: String(blastProgress.failed),
                })}
          </p>
          <div className="flex items-center gap-2">
            {blastProgress.status === "sending" ? (
              <Link
                href={`/loyalty/broadcasts/${encodeURIComponent(blastProgress.campaignId)}`}
                className="text-sm underline-offset-2 hover:underline"
              >
                {t("loyalty.blastViewProgress")}
              </Link>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBlastProgress(null)}
            >
              {t("common.close")}
            </Button>
          </div>
        </div>
      ) : null}

      <LoyaltyMemberBlastModals
        selectedCount={checkedIds.size}
        pickerOpen={pickerOpen}
        composeChannel={composeChannel}
        preview={blastPreview}
        previewLoading={blastPreviewLoading}
        previewError={blastPreviewError}
        sending={blastSending}
        sendError={blastError}
        sendResult={blastResult}
        onClosePicker={() => setPickerOpen(false)}
        onPickChannel={(channel) => {
          setComposeChannel(channel);
          setPickerOpen(false);
          setBlastError(null);
          setBlastResult(null);
        }}
        onCloseCompose={() => setComposeChannel(null)}
        onSend={(payload) => void sendGuestBlast(payload)}
      />

      {loading ? (
        <div className="overflow-hidden rounded-xl border border-foreground/10">
          <Table className="min-w-[96rem]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10" />
                <TableHead>{t("common.name")}</TableHead>
                <TableHead>{t("loyalty.phone")}</TableHead>
                <TableHead>{t("loyalty.channels")}</TableHead>
                <TableHead>{t("loyalty.walletCol")}</TableHead>
                <TableHead className="text-right">{t("loyalty.balance")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 8 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <Skeleton className="size-4" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-28" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-24" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-20" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-16" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="ml-auto h-4 w-12" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : guests.length === 0 ? (
        <Empty className="border border-dashed border-foreground/15">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon />
            </EmptyMedia>
            <EmptyTitle>
              {hasActiveFilters || tab !== "registered"
                ? t("loyalty.noMembersMatch")
                : t("loyalty.noMembers")}
            </EmptyTitle>
            <EmptyDescription>{t("loyalty.membersSubtitle")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl border border-foreground/10">
          <Table className="min-w-[96rem]">
            <TableHeader>
              <TableRow className="text-xs text-foreground/50">
                <TableHead className="w-10 pl-4" scope="col">
                  <Checkbox
                    checked={pageAllChecked}
                    indeterminate={pageIndeterminate}
                    onCheckedChange={(checked) => togglePageChecked(checked === true)}
                    aria-label={t("loyalty.selectPage")}
                  />
                </TableHead>
                <SortHeader
                  label={t("common.name")}
                  field="name"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                />
                <SortHeader
                  label={t("loyalty.phone")}
                  field="phoneE164"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                />
                <TableHead scope="col">{t("loyalty.channels")}</TableHead>
                <SortHeader
                  label={t("loyalty.walletCol")}
                  field="walletPlatform"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                />
                <SortHeader
                  label={t("loyalty.balance")}
                  field="balance"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                  className="text-right"
                />
                <SortHeader
                  label={t("loyalty.visits")}
                  field="visitCount"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                  className="text-right"
                />
                <SortHeader
                  label={t("loyalty.visits90d")}
                  field="visits90d"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                  className="text-right"
                />
                <SortHeader
                  label={t("loyalty.ordersValue")}
                  field="lifetimeSpendMinor"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                  className="text-right"
                />
                <SortHeader
                  label={t("loyalty.spend90d")}
                  field="spend90d"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                  className="text-right"
                />
                <SortHeader
                  label={t("loyalty.lastVisited")}
                  field="lastVisitedAt"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                />
                <SortHeader
                  label={t("loyalty.firstOrder")}
                  field="iikoFirstOrderAt"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                />
                <TableHead scope="col">{t("loyalty.email")}</TableHead>
                <SortHeader
                  label={t("loyalty.iikoSynced")}
                  field="iikoPulledAt"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                />
                <TableHead scope="col">{t("common.status")}</TableHead>
                <SortHeader
                  label={t("loyalty.created")}
                  field="createdAt"
                  sort={sort}
                  order={order}
                  onSort={onSort}
                />
              </TableRow>
            </TableHeader>
            <TableBody>
              {guests.map((g) => (
                <TableRow
                  key={g.id}
                  className="cursor-pointer"
                  onClick={() => void openGuest(g)}
                >
                  <TableCell className="pl-4" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={checkedIds.has(g.id)}
                      onCheckedChange={(checked) => toggleChecked(g.id, checked === true)}
                      aria-label={t("loyalty.selectMember", { name: g.name })}
                    />
                  </TableCell>
                  <TableCell className="font-medium">
                    <span className="inline-flex flex-wrap items-center gap-2">
                      {g.name}
                      {g.isLegacy ? (
                        <Badge
                          variant="secondary"
                          className="bg-amber-500/15 text-amber-800 dark:text-amber-200"
                        >
                          {t("loyalty.legacyBadge")}
                        </Badge>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-foreground/70">
                    {g.phoneE164}
                  </TableCell>
                  <TableCell className="text-xs text-foreground/70">
                    {channelBadges(g)}
                  </TableCell>
                  <TableCell className="text-xs text-foreground/70">
                    {walletLabel(g)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{g.balance}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {g.visitCount ?? 0}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {g.visits90d ?? 0}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-foreground/80">
                    {formatMinorCurrency(g.lifetimeSpendMinor ?? 0, currency, locale)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-foreground/80">
                    {formatMinorCurrency(g.spend90d ?? 0, currency, locale)}
                  </TableCell>
                  <TableCell className="text-foreground/70">
                    {formatVisitDate(g.lastVisitedAt, t("loyalty.neverVisited"), locale)}
                  </TableCell>
                  <TableCell className="text-foreground/70">
                    {formatVisitDate(g.iikoFirstOrderAt, t("loyalty.neverVisited"), locale)}
                  </TableCell>
                  <TableCell className="text-xs text-foreground/70">
                    {g.email || "—"}
                  </TableCell>
                  <TableCell className="text-foreground/70">
                    {formatVisitDate(g.iikoPulledAt, "—", locale)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusBadgeVariant(g.status)}>
                      {statusLabel(g.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-foreground/70">
                    {formatVisitDate(g.createdAt, "—", locale)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {!loading && total > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-foreground/60">
            {t("loyalty.pageOf", { page: String(page), totalPages: String(totalPages) })}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              {t("loyalty.prevPage")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              {t("loyalty.nextPage")}
            </Button>
          </div>
        </div>
      ) : null}

      <Sheet
        open={selected != null}
        onOpenChange={(open) => {
          if (!open) closeMember();
        }}
      >
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-hidden p-0 sm:max-w-3xl"
          showCloseButton
        >
          {selected ? (
            <>
              <SheetHeader className="border-b">
                <SheetTitle className="inline-flex flex-wrap items-center gap-2">
                  {selected.name}
                  {selected.isLegacy ? (
                    <Badge
                      variant="secondary"
                      className="bg-amber-500/15 text-amber-800 dark:text-amber-200"
                    >
                      {t("loyalty.legacyBadge")}
                    </Badge>
                  ) : null}
                </SheetTitle>
                <SheetDescription className="font-mono text-xs">
                  {selected.phoneE164}
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 overflow-y-auto px-4 py-4">
                <div className="grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <p>
                    {t("loyalty.balance")}: <strong>{selected.balance}</strong>
                  </p>
                  <p className="inline-flex flex-wrap items-center gap-2">
                    {t("common.status")}:{" "}
                    <Badge variant={statusBadgeVariant(selected.status)}>
                      {statusLabel(selected.status)}
                    </Badge>
                  </p>
                  <p className="inline-flex flex-wrap items-center gap-2">
                    {t("loyalty.channels")}: {channelBadges(selected)}
                  </p>
                  <p>
                    {t("loyalty.walletCol")}: <strong>{walletLabel(selected)}</strong>
                  </p>
                  <p>
                    {t("loyalty.email")}: <strong>{selected.email || "—"}</strong>
                  </p>
                  <p>
                    {t("loyalty.acquisitionSourceFilter")}:{" "}
                    <strong>{acquisitionSourceLabel(selected.acquisitionSource)}</strong>
                  </p>
                  <p>
                    {t("loyalty.lastVisited")}:{" "}
                    <strong>
                      {formatVisitDate(
                        selected.lastVisitedAt,
                        t("loyalty.neverVisited"),
                        locale,
                      )}
                    </strong>
                  </p>
                  <p>
                    {t("loyalty.firstOrder")}:{" "}
                    <strong>
                      {formatVisitDate(
                        selected.iikoFirstOrderAt,
                        t("loyalty.neverVisited"),
                        locale,
                      )}
                    </strong>
                  </p>
                  <p>
                    {t("loyalty.registered")}:{" "}
                    <strong>
                      {formatVisitDate(selected.iikoWhenRegisteredAt, "—", locale)}
                    </strong>
                  </p>
                  <p>
                    {t("loyalty.ordersValue")}:{" "}
                    <strong>
                      {formatMinorCurrency(
                        selected.lifetimeSpendMinor ?? 0,
                        currency,
                        locale,
                      )}
                    </strong>
                  </p>
                  <p>
                    {t("loyalty.visits")}: <strong>{selected.visitCount ?? 0}</strong>
                  </p>
                </div>

                {detailError ? (
                  <Alert variant="destructive" className="mt-4">
                    <AlertDescription>{detailError}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="mt-4 flex flex-wrap items-end gap-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="members-points">{t("loyalty.points")}</Label>
                    <Input
                      id="members-points"
                      type="number"
                      value={pointsInput}
                      onChange={(e) => setPointsInput(e.target.value)}
                      className="w-24"
                    />
                  </div>
                  <div className="flex min-w-[12rem] flex-1 flex-col gap-1.5">
                    <Label htmlFor="members-note">{t("loyalty.noteOptional")}</Label>
                    <Input
                      id="members-note"
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    disabled={mutating}
                    onClick={() => void mutatePoints("earn")}
                  >
                    {t("loyalty.earn")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={mutating}
                    onClick={() => void mutatePoints("redeem")}
                  >
                    {t("loyalty.redeem")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={mutating}
                    onClick={() => void mutatePoints("adjust")}
                  >
                    {t("loyalty.adjust")}
                  </Button>
                </div>
                {mutationError ? (
                  <Alert variant="destructive" className="mt-2">
                    <AlertDescription>{mutationError}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="mt-6 flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">{t("loyalty.ordersTitle")}</h3>
                  {detailLoading ? (
                    <div className="flex flex-col gap-2">
                      <Skeleton className="h-10 w-full" />
                      <Skeleton className="h-10 w-full" />
                    </div>
                  ) : orders.length === 0 ? (
                    <p className="text-sm text-foreground/60">{t("loyalty.noOrders")}</p>
                  ) : (
                    <ul className="divide-y divide-foreground/8 overflow-hidden rounded-xl border border-foreground/10">
                      {orders.map((order) => {
                        const open = expandedOrderId === order.id;
                        return (
                          <li key={order.id} className="bg-background/40">
                            <button
                              type="button"
                              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-foreground/5"
                              onClick={() =>
                                setExpandedOrderId((id) =>
                                  id === order.id ? null : order.id,
                                )
                              }
                            >
                              <span>
                                {formatVisitDate(order.occurredAt, "—", locale)} ·{" "}
                                {formatMinorCurrency(
                                  order.amountMinor,
                                  order.currency || currency,
                                  locale,
                                )}{" "}
                                · {order.pointsEarned} pts
                                {order.waiterName?.trim()
                                  ? ` · ${order.waiterName.trim()}`
                                  : ""}
                                {typeof order.tableNumber === "number"
                                  ? ` · Стол ${order.tableNumber}`
                                  : ""}
                              </span>
                              <span className="flex items-center gap-2 text-xs text-foreground/50">
                                {order.review ? (
                                  <ReviewRatingBadge
                                    value={order.review.avg}
                                    title={t("loyalty.reviewBadgeTitle")}
                                  />
                                ) : null}
                                {open ? "−" : "+"} {order.items.length} {t("loyalty.items")}
                              </span>
                            </button>
                            {open ? (
                              <ul className="flex flex-col gap-1 border-t border-foreground/8 bg-foreground/[0.02] px-3 py-2 text-xs text-foreground/75">
                                {order.items.length === 0 ? (
                                  <li>{t("loyalty.noOrderItems")}</li>
                                ) : (
                                  order.items.map((item) => (
                                    <li key={item.id} className="flex justify-between gap-2">
                                      <span>
                                        {item.productName || item.productId} × {item.quantity}
                                        <span className="ml-2 text-foreground/45">
                                          {item.attribution === "attributed"
                                            ? t("loyalty.itemAttributed")
                                            : t("loyalty.itemShared")}
                                        </span>
                                      </span>
                                      <span className="tabular-nums">
                                        {formatMinorCurrency(
                                          item.lineTotalMinor,
                                          order.currency || currency,
                                          locale,
                                        )}
                                      </span>
                                    </li>
                                  ))
                                )}
                              </ul>
                            ) : null}
                            {open &&
                            isOwner &&
                            !order.voided &&
                            order.locationId &&
                            !order.review ? (
                              <div className="border-t border-foreground/8 px-3 py-3">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={reviewRequestSendingId === order.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void sendReviewRequest(order);
                                  }}
                                >
                                  {reviewRequestSendingId === order.id
                                    ? t("loyalty.sendingReviewRequest")
                                    : t("loyalty.sendReviewRequest")}
                                </Button>
                                {reviewRequestNotice?.orderId === order.id ? (
                                  <p
                                    className={cn(
                                      "mt-2 text-xs",
                                      reviewRequestNotice.kind === "ok"
                                        ? "text-emerald-700 dark:text-emerald-300"
                                        : "text-red-700 dark:text-red-300",
                                    )}
                                  >
                                    {reviewRequestNotice.text}
                                  </p>
                                ) : null}
                              </div>
                            ) : null}
                            {open && order.review ? (
                              <div className="border-t border-foreground/8 px-3 py-3">
                                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-foreground/50">
                                  {t("loyalty.reviewBadgeTitle")}
                                </p>
                                <ReviewDetails review={order.review} showVisit={false} />
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {!detailLoading && generalReviews.length > 0 ? (
                  <div className="mt-6 flex flex-col gap-2">
                    <h3 className="text-sm font-semibold">{t("loyalty.generalReviews")}</h3>
                    <ul className="divide-y divide-foreground/8 overflow-hidden rounded-xl border border-foreground/10">
                      {generalReviews.map((review) => {
                        const open = expandedGeneralReviewId === review.id;
                        return (
                          <li key={review.id} className="bg-background/40">
                            <button
                              type="button"
                              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-foreground/5"
                              onClick={() =>
                                setExpandedGeneralReviewId((id) =>
                                  id === review.id ? null : review.id,
                                )
                              }
                            >
                              <span>{formatReviewDate(review.createdAt, locale)}</span>
                              <ReviewRatingBadge value={review.avg} />
                            </button>
                            {open ? (
                              <div className="border-t border-foreground/8 px-3 py-3">
                                <ReviewDetails review={review} showVisit={false} />
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-6 flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">
                    {t("loyalty.recentTransactions")}
                  </h3>
                  {detailLoading ? (
                    <div className="flex flex-col gap-2">
                      <Skeleton className="h-10 w-full" />
                      <Skeleton className="h-10 w-full" />
                    </div>
                  ) : transactions.length === 0 ? (
                    <p className="text-sm text-foreground/60">
                      {t("loyalty.noTransactions")}
                    </p>
                  ) : (
                    <ul className="divide-y divide-foreground/8 overflow-hidden rounded-xl border border-foreground/10">
                      {transactions.map((tx) => (
                        <li
                          key={tx.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                        >
                          <span>
                            {tx.kind} · {tx.note || "—"}
                          </span>
                          <span className="tabular-nums font-medium">
                            {tx.points > 0 ? `+${tx.points}` : tx.points}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
