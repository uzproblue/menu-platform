import { authApiJson } from "./client";

export type ReviewRequestCopyMap = Record<
  string,
  { title: string; body: string; manual?: boolean }
>;

export type TranslateReviewRequestInput = {
  sourceLang: string;
  title: string;
  body: string;
  /** Current translations; entries with `manual: true` are kept as-is. */
  translations?: ReviewRequestCopyMap;
};

export type TranslateReviewRequestResponse = {
  langs: string[];
  translations: ReviewRequestCopyMap;
  synced: boolean;
};

export async function translateReviewRequestWithAuthServer(
  accessToken: string,
  restaurantId: string,
  body: TranslateReviewRequestInput,
) {
  return authApiJson<TranslateReviewRequestResponse>({
    path: `/api/restaurants/${encodeURIComponent(restaurantId)}/review-request/translate`,
    method: "POST",
    accessToken,
    restaurantId,
    body,
    timeoutMs: 30_000,
  });
}
