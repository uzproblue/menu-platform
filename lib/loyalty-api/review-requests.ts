import { loyaltyApiJson } from "./client";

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
