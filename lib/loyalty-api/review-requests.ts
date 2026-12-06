import { loyaltyApiJson } from "./client";
import type { LoyaltySentReviewRequestsResponse } from "./types";

export const REVIEW_REQUEST_CHANNELS = ["webpush", "whatsapp", "telegram"] as const;
export type ReviewRequestChannel = (typeof REVIEW_REQUEST_CHANNELS)[number];

export type ReviewChannelSetting = { channel: ReviewRequestChannel; enabled: boolean };

export type ReviewTranslation = { title: string; body: string; manual?: boolean };

export type ReviewRequestConfig = {
  restaurantId?: string;
  enabled: boolean;
  channels: ReviewChannelSetting[];
  sourceLang: string;
  sourceTitle: string;
  sourceBody: string;
  translations: Record<string, ReviewTranslation>;
};

export const REVIEW_TITLE_MAX = 60;
export const REVIEW_BODY_MAX = 300;

export type ListSentReviewRequestsParams = {
  locationId?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
};

export async function getReviewRequestConfigWithAuthServer(
  accessToken: string,
  restaurantId: string | undefined,
) {
  return loyaltyApiJson<{ config: ReviewRequestConfig }>({
    path: "/api/admin/review-request-config",
    method: "GET",
    accessToken,
    restaurantId,
  });
}

export async function putReviewRequestConfigWithAuthServer(
  accessToken: string,
  restaurantId: string | undefined,
  config: Omit<ReviewRequestConfig, "restaurantId">,
) {
  return loyaltyApiJson<{ config: ReviewRequestConfig }>({
    path: "/api/admin/review-request-config",
    method: "PUT",
    accessToken,
    restaurantId,
    body: config,
  });
}

export async function listSentReviewRequestsWithAuthServer(
  accessToken: string,
  restaurantId: string | undefined,
  params: ListSentReviewRequestsParams = {},
) {
  const qs = new URLSearchParams();
  if (params.locationId) qs.set("locationId", params.locationId);
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  if (params.limit != null) qs.set("limit", String(params.limit));
  if (params.offset != null) qs.set("offset", String(params.offset));
  const query = qs.toString();
  return loyaltyApiJson<LoyaltySentReviewRequestsResponse>({
    path: `/api/admin/review-requests${query ? `?${query}` : ""}`,
    method: "GET",
    accessToken,
    restaurantId,
  });
}
