import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import {
  translateReviewRequestWithAuthServer,
  type TranslateReviewRequestInput,
} from "@/lib/auth-api/review-request";
import { authOptions } from "@/lib/auth-options";
import { requireLoyaltyRestaurantAccess } from "@/lib/loyalty-api/restaurant-access";

/** Previews the auto-translation of the review request copy without saving it. */
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const token = session?.accessToken;
  if (!token) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const access = await requireLoyaltyRestaurantAccess(token);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error, message: access.message },
      { status: access.status },
    );
  }

  const body = (await req.json().catch(() => null)) as TranslateReviewRequestInput | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "invalid_body", message: "expected JSON object" },
      { status: 400 },
    );
  }

  const result = await translateReviewRequestWithAuthServer(token, access.restaurantId, body);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }
  return NextResponse.json(result.data);
}
