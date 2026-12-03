import { loyaltyApiJson } from "./client";
import type { LoyaltyReviewsResponse } from "./types";

export type ListReviewsParams = {
  locationId?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
};

export async function listReviewsWithAuthServer(
  accessToken: string,
  restaurantId: string | undefined,
  params: ListReviewsParams = {},
) {
  const qs = new URLSearchParams();
  if (params.locationId) qs.set("locationId", params.locationId);
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  if (params.limit != null) qs.set("limit", String(params.limit));
  if (params.offset != null) qs.set("offset", String(params.offset));
  const query = qs.toString();
  return loyaltyApiJson<LoyaltyReviewsResponse>({
    path: `/api/admin/reviews${query ? `?${query}` : ""}`,
    method: "GET",
    accessToken,
    restaurantId,
  });
}
