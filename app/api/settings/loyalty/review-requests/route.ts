import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { translateReviewRequestWithAuthServer } from "@/lib/auth-api/review-request";
import { authOptions } from "@/lib/auth-options";
import {
  getReviewRequestConfigWithAuthServer,
  putReviewRequestConfigWithAuthServer,
  type ReviewRequestConfig,
} from "@/lib/loyalty-api/review-requests";
import { requireLoyaltyRestaurantAccess } from "@/lib/loyalty-api/restaurant-access";

async function authorize() {
  const session = await getServerSession(authOptions);
  const token = session?.accessToken;
  if (!token) {
    return { response: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  const access = await requireLoyaltyRestaurantAccess(token);
  if (!access.ok) {
    return {
      response: NextResponse.json(
        { error: access.error, message: access.message },
        { status: access.status },
      ),
    };
  }
  return { token, restaurantId: access.restaurantId };
}

export async function GET() {
  const auth = await authorize();
  if ("response" in auth) return auth.response;

  const result = await getReviewRequestConfigWithAuthServer(auth.token, auth.restaurantId);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }
  return NextResponse.json(result.data);
}

type PutBody = Partial<ReviewRequestConfig> & { translate?: boolean };

/** Saves the config. With `translate: true` the copy is first auto-translated (manual edits kept). */
export async function PUT(req: Request) {
  const auth = await authorize();
  if ("response" in auth) return auth.response;

  const body = (await req.json().catch(() => null)) as PutBody | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "invalid_body", message: "expected JSON object" },
      { status: 400 },
    );
  }

  const { translate, ...config } = body;
  let translationSynced: boolean | null = null;
  const sourceLang = typeof config.sourceLang === "string" ? config.sourceLang : "";
  const title = typeof config.sourceTitle === "string" ? config.sourceTitle.trim() : "";
  const text = typeof config.sourceBody === "string" ? config.sourceBody.trim() : "";

  if (translate === true && sourceLang && title && text) {
    const translated = await translateReviewRequestWithAuthServer(
      auth.token,
      auth.restaurantId,
      { sourceLang, title, body: text, translations: config.translations ?? {} },
    );
    if (translated.ok) {
      config.translations = translated.data.translations;
      translationSynced = translated.data.synced;
    } else {
      translationSynced = false;
    }
  }

  const result = await putReviewRequestConfigWithAuthServer(
    auth.token,
    auth.restaurantId,
    config as Omit<ReviewRequestConfig, "restaurantId">,
  );
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }
  return NextResponse.json({ ...result.data, translationSynced });
}
