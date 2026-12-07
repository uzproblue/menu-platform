import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth-options";
import {
  getRestaurantLinkPageWithAuthServer,
  putRestaurantLinkPageWithAuthServer,
  type RestaurantLinkPageInput,
} from "@/lib/auth-api";
import { isLinkPageThemeId } from "@/lib/link-page-theme";
import { getSelectedRestaurantIdFromCookies } from "@/lib/restaurant-context";
import { syncAndPurgeLinksPublicExport } from "@/lib/sync-links-public-export";

async function authorize() {
  const session = await getServerSession(authOptions);
  const token = session?.accessToken;
  if (!token) {
    return { response: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  const restaurantId = await getSelectedRestaurantIdFromCookies();
  if (!restaurantId) {
    return {
      response: NextResponse.json(
        { error: "invalid_body", message: "restaurant context required" },
        { status: 400 },
      ),
    };
  }
  return { token, restaurantId };
}

export async function GET() {
  const auth = await authorize();
  if ("response" in auth) return auth.response;

  const result = await getRestaurantLinkPageWithAuthServer(
    auth.token,
    auth.restaurantId,
  );
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }

  const linksPublicBase =
    process.env.LINKS_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") ||
    process.env.NEXT_PUBLIC_LINKS_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") ||
    "";

  return NextResponse.json({
    ...result.data,
    publicBaseUrl: linksPublicBase,
    publicUrl:
      linksPublicBase && result.data.slug
        ? `${linksPublicBase}/${result.data.slug}`
        : null,
  });
}

export async function PUT(req: Request) {
  const auth = await authorize();
  if ("response" in auth) return auth.response;

  const body = (await req.json().catch(() => null)) as
    | (RestaurantLinkPageInput & { previousCustomDomain?: string | null })
    | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "invalid_body", message: "expected JSON object" },
      { status: 400 },
    );
  }

  if (!isLinkPageThemeId(body.themeId)) {
    return NextResponse.json(
      { error: "invalid_body", message: "unknown themeId" },
      { status: 400 },
    );
  }

  const previousCustomDomain =
    typeof body.previousCustomDomain === "string"
      ? body.previousCustomDomain
      : body.previousCustomDomain === null
        ? null
        : undefined;

  const input: RestaurantLinkPageInput = {
    enabled: Boolean(body.enabled),
    title: typeof body.title === "string" ? body.title : "",
    bio: typeof body.bio === "string" ? body.bio : "",
    avatarUrl:
      body.avatarUrl === null || body.avatarUrl === undefined
        ? null
        : String(body.avatarUrl),
    themeId: body.themeId,
    customDomain:
      body.customDomain === null || body.customDomain === undefined
        ? null
        : String(body.customDomain),
    links: Array.isArray(body.links) ? body.links : [],
    ...(body.contact && typeof body.contact === "object"
      ? { contact: body.contact }
      : {}),
    ...(body.themeMedia && typeof body.themeMedia === "object"
      ? { themeMedia: body.themeMedia }
      : {}),
  };

  const result = await putRestaurantLinkPageWithAuthServer(
    auth.token,
    auth.restaurantId,
    input,
  );
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }

  const exportResult = await syncAndPurgeLinksPublicExport({
    restaurantId: result.data.restaurantId,
    slug: result.data.slug,
    enabled: result.data.enabled,
    title: result.data.title,
    bio: result.data.bio,
    avatarUrl: result.data.avatarUrl,
    themeId: result.data.themeId,
    translationLangs: result.data.translationLangs ?? [],
    translations: result.data.translations ?? [],
    links: result.data.links,
    contact: result.data.contact,
    themeMedia: result.data.themeMedia,
    customDomain: result.data.customDomain,
    previousCustomDomain:
      previousCustomDomain !== undefined ? previousCustomDomain : null,
  });

  const linksPublicBase =
    process.env.LINKS_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") ||
    process.env.NEXT_PUBLIC_LINKS_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") ||
    "";

  return NextResponse.json({
    ...result.data,
    publicBaseUrl: linksPublicBase,
    publicUrl:
      linksPublicBase && result.data.slug
        ? `${linksPublicBase}/${result.data.slug}`
        : null,
    export: exportResult,
  });
}
