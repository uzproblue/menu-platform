export type LoyaltyGuestChannels = {
  whatsapp: boolean;
  telegram: boolean;
  wallet: boolean;
  webpush: boolean;
};

export type LoyaltyGuest = {
  id: string;
  restaurantId: string;
  phoneE164: string;
  name: string;
  dateOfBirth?: string | null;
  email?: string | null;
  balance: number;
  status: string;
  marketingConsent: boolean;
  consentVersion: string;
  isLegacy?: boolean;
  walletInstalledAt?: string | null;
  walletPlatform?: "apple" | "google" | string | null;
  legacyConvertedAt?: string | null;
  whatsappVerifiedAt?: string | null;
  telegramVerifiedAt?: string | null;
  /** Blast reachability; present when API enriches the guest. */
  channels?: LoyaltyGuestChannels;
  iikoCustomerId?: string | null;
  iikoPulledAt?: string | null;
  iikoWhenRegisteredAt?: string | null;
  iikoFirstOrderAt?: string | null;
  lastVisitedAt: string | null;
  lifetimeSpendMinor: number;
  visitCount?: number;
  visits90d?: number;
  spend90d?: number;
  acquisitionSource?: string | null;
  acquisitionMedium?: string | null;
  acquisitionCampaign?: string | null;
  analyticsVisitorId?: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type LoyaltySegmentKey =
  | "champions"
  | "loyal"
  | "potential_loyalists"
  | "new_members"
  | "at_risk"
  | "lapsed"
  | "hibernating"
  | "birthday_this_week"
  | "high_balance"
  | "legacy_members";

export type LoyaltySegmentSummary = {
  key: LoyaltySegmentKey | string;
  labelEn: string;
  descriptionEn: string;
  isOverlay: boolean;
  sortOrder: number;
  ruleVersion: string;
  memberCount: number;
  avgSpendMinor: number;
  avgVisits: number;
  avgDaysSinceVisit: number | null;
};

export type LoyaltySegmentJobRun = {
  id: string;
  status: string;
  guestCount: number;
  runDate: string;
  startedAt: string | null;
  finishedAt: string | null;
  errorMessage: string | null;
};

export type SegmentsListResponse = {
  segments: LoyaltySegmentSummary[];
  currency?: string;
  runDate: string | null;
  lastRun: LoyaltySegmentJobRun | null;
};

export type SegmentMembersResponse = {
  segmentKey: string;
  guests: LoyaltyGuest[];
  total: number;
  page: number;
  limit: number;
};

export type LoyaltySegmentAction = {
  id: string;
  restaurantId: string;
  runDate: string;
  segmentKey: string | null;
  type: string;
  title: string;
  body: string;
  priority: number;
  ctaType: "create_promotion" | "view_members" | "birthday_campaign" | string;
  ctaPayload: Record<string, unknown>;
  status: "open" | "dismissed" | "acted" | string;
  source: string;
  createdAt: string | null;
  updatedAt: string | null;
};

export type SegmentActionsResponse = {
  runDate: string;
  actions: LoyaltySegmentAction[];
};

export type SegmentRunResponse = {
  queued: boolean;
  runDate?: string;
  jobRunId?: string;
  guestCount?: number;
  actionCount?: number;
};

export type LoyaltyLedgerEntry = {
  id: string;
  kind: string;
  points: number;
  promotionId: string | null;
  reference: string | null;
  note: string | null;
  createdAt: string | null;
};

export type LoyaltyGuestOrderItem = {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  positionId: string | null;
  attribution: "attributed" | "shared" | string;
  modifiers: unknown[];
};

export type LoyaltyReviewDish = {
  productId: string;
  /** From the order's items; null when unavailable. */
  productName: string | null;
  verdict: "again" | "ok" | "not_mine" | string;
  chips: string[];
};

export type LoyaltyOrderReview = {
  id: string;
  kind: "visit" | "general";
  externalOrderId: string;
  locationId: string;
  createdAt: string | null;
  atmosphere: number;
  service: number;
  taste: number;
  serviceSpeed: number | null;
  serviceGreeting: number | null;
  serviceAttentiveness: number | null;
  /** Mean of atmosphere, service and taste. */
  avg: number;
  dishes: LoyaltyReviewDish[];
  order: {
    occurredAt: string | null;
    tableNumber: number | null;
    waiterName: string | null;
    amountMinor: number;
    currency: string;
  } | null;
};

export type LoyaltyReviewListItem = LoyaltyOrderReview & {
  guest: { id: string; name: string; phoneE164: string };
};

export type LoyaltyReviewsSummary = {
  count: number;
  avg: number | null;
  categories: {
    atmosphere: number | null;
    service: number | null;
    taste: number | null;
    serviceSpeed: number | null;
    serviceGreeting: number | null;
    serviceAttentiveness: number | null;
  };
  distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
};

export type LoyaltyReviewsResponse = {
  summary: LoyaltyReviewsSummary;
  reviews: LoyaltyReviewListItem[];
  total: number;
  limit: number;
  offset: number;
};

export type LoyaltySentReviewRequest = {
  id: string;
  guestId: string;
  guest: { id: string; name: string | null; phoneE164: string };
  locationId: string;
  externalOrderId: string;
  channel: string | null;
  createdAt: string;
  reviewed: boolean;
};

export type LoyaltySentReviewRequestsResponse = {
  requests: LoyaltySentReviewRequest[];
  total: number;
  limit: number;
  offset: number;
};

export type LoyaltyGuestOrder = {
  id: string;
  externalOrderId: string;
  occurredAt: string | null;
  amountMinor: number;
  currency: string;
  pointsEarned: number;
  source: string;
  locationId: string | null;
  waiterId: string | null;
  waiterName: string | null;
  tableId: string | null;
  tableNumber: number | null;
  /** Deleted/voided iiko order — history only. */
  voided?: boolean;
  items: LoyaltyGuestOrderItem[];
  /** The guest's review of this visit, when they left one. */
  review?: LoyaltyOrderReview | null;
};

export type LoyaltyPromotion = {
  id: string;
  restaurantId: string;
  name: string;
  description: string | null;
  type: string;
  rules: unknown;
  pointsCost: number | null;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type GuestsListSort =
  | "createdAt"
  | "lastVisitedAt"
  | "lifetimeSpendMinor"
  | "balance"
  | "name"
  | "visitCount"
  | "visits90d"
  | "spend90d"
  | "phoneE164"
  | "whatsappVerifiedAt"
  | "telegramVerifiedAt"
  | "iikoPulledAt"
  | "iikoFirstOrderAt"
  | "walletInstalledAt"
  | "walletPlatform";

export type GuestsListParams = {
  q?: string;
  status?: "active" | "blocked";
  isLegacy?: boolean;
  lastVisitedFrom?: string;
  lastVisitedTo?: string;
  minSpend?: number;
  maxSpend?: number;
  minVisits?: number;
  maxVisits?: number;
  minBalance?: number;
  maxBalance?: number;
  verified?: "whatsapp" | "telegram" | "any" | "none";
  /** Blast reachability: whatsapp | telegram | wallet | webpush | any | none */
  channel?: "whatsapp" | "telegram" | "wallet" | "webpush" | "any" | "none";
  hasWallet?: boolean;
  walletPlatform?: "apple" | "google";
  iikoMatched?: boolean;
  marketingConsent?: boolean;
  acquisitionSource?: string;
  /** When set, filter by presence of non-voided GuestOrder rows. */
  hasOrders?: boolean;
  page?: number;
  limit?: number;
  sort?: GuestsListSort;
  order?: "asc" | "desc";
};

export type GuestsListResponse = {
  guests: LoyaltyGuest[];
  total: number;
  page: number;
  limit: number;
  /** Null until the restaurant has an earn config. */
  currency: string | null;
  earnConfigured?: boolean;
};

export type GuestDetailResponse = {
  guest: LoyaltyGuest;
  recentTransactions: LoyaltyLedgerEntry[];
  orders?: LoyaltyGuestOrder[];
  /** Reviews left without a recent visit (not tied to an order). */
  generalReviews?: LoyaltyOrderReview[];
};
export type PromotionsListResponse = { promotions: LoyaltyPromotion[] };
export type PromotionResponse = { promotion: LoyaltyPromotion };
export type PointsMutationResponse = {
  ledgerEntryId: string;
  balance: number;
};
