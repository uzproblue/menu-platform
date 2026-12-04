import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth-options";
import { getSelectedRestaurantIdFromCookies } from "@/lib/restaurant-context";
import {
  deleteLocationWithAuthServer,
  getLocationWithAuthServer,
  updateLocationDetailsWithAuthServer,
} from "@/lib/auth-api";
import { validateTranslationLangsInput } from "@/lib/menu-translation-langs";
import { parseServiceFeePercentInput } from "@/lib/service-fee";
import {
  isLocationExportStrict,
  purgeLocationPublicExportUrl,
  scheduleOrAwaitLocationPublicExport,
  toLocationExportApiField,
} from "@/lib/sync-location-public-export";
import { PlatformEvent, trackStaffMutation } from "@/lib/analytics/server";
import { syncDeliveryDomainKV } from "@/lib/delivery-domain-kv";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ locationId: string }> },
) {
  const session = await getServerSession(authOptions);
  const token = session?.accessToken;
  if (!token) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const restaurantId = await getSelectedRestaurantIdFromCookies();

  const { locationId } = await ctx.params;
  const trimmedId = locationId?.trim();
  if (!trimmedId) {
    return NextResponse.json(
      { error: "invalid_body", message: "locationId is required" },
      { status: 400 },
    );
  }

  const result = await getLocationWithAuthServer(token, trimmedId, restaurantId);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }

  return NextResponse.json(result.data, { status: 200 });
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ locationId: string }> },
) {
  const session = await getServerSession(authOptions);
  const token = session?.accessToken;
  if (!token) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const restaurantId = await getSelectedRestaurantIdFromCookies();

  const { locationId } = await ctx.params;
  const trimmedId = locationId?.trim();
  if (!trimmedId) {
    return NextResponse.json(
      { error: "invalid_body", message: "locationId is required" },
      { status: 400 },
    );
  }

  let body: unknown;
  try {
    body = (await req.json()) as unknown;
  } catch {
    return NextResponse.json(
      { error: "invalid_body", message: "invalid JSON body" },
      { status: 400 },
    );
  }

  if (typeof body !== "object" || body === null) {
    return NextResponse.json(
      { error: "invalid_body", message: "expected JSON object" },
      { status: 400 },
    );
  }

  const o = body as Record<string, unknown>;
  const payload: {
    name?: string;
    type?: "dine_in" | "delivery";
    currency?: string;
    timezone?: string;
    logoUrl?: string | null;
    coverImageUrl?: string | null;
    qrCenterImageUrl?: string;
    address?: string | null;
    phoneNumber?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    translationLangs?: string[];
    posOrganizationId?: string | null;
    posTerminalGroupId?: string | null;
    posApiToken?: string | null;
    externalMenuId?: string | null;
    chefAlertChatId?: string | null;
    instagramUrl?: string | null;
    twoGisUrl?: string | null;
    twoGisExportCategoryIds?: string[];
    ordersEnabled?: boolean;
    loyaltyPushEnabled?: boolean;
    serviceFeeEnabled?: boolean;
    serviceFeePercent?: number;
    customDomain?: string | null;
  } = {};

  if ("name" in o) {
    if (typeof o.name !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "name must be a string" },
        { status: 400 },
      );
    }
    payload.name = o.name.trim();
  }
  if ("currency" in o) {
    if (typeof o.currency !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "currency must be a string" },
        { status: 400 },
      );
    }
    payload.currency = o.currency.trim().toUpperCase();
  }
  if ("timezone" in o) {
    if (typeof o.timezone !== "string" || !o.timezone.trim()) {
      return NextResponse.json(
        { error: "invalid_body", message: "timezone must be a non-empty string" },
        { status: 400 },
      );
    }
    payload.timezone = o.timezone.trim();
  }
  if ("logoUrl" in o) {
    if (o.logoUrl !== null && typeof o.logoUrl !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "logoUrl must be a string or null" },
        { status: 400 },
      );
    }
    const v = o.logoUrl === null ? "" : o.logoUrl.trim();
    payload.logoUrl = v.length ? v : null;
  }
  if ("qrCenterImageUrl" in o) {
    if (typeof o.qrCenterImageUrl !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "qrCenterImageUrl must be a string" },
        { status: 400 },
      );
    }
    payload.qrCenterImageUrl = o.qrCenterImageUrl.trim();
  }
  if ("type" in o) {
    if (o.type !== "dine_in" && o.type !== "delivery") {
      return NextResponse.json(
        { error: "invalid_body", message: "type must be either 'dine_in' or 'delivery'" },
        { status: 400 },
      );
    }
    payload.type = o.type;
  }
  if ("coverImageUrl" in o) {
    if (o.coverImageUrl !== null && typeof o.coverImageUrl !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "coverImageUrl must be a string or null" },
        { status: 400 },
      );
    }
    payload.coverImageUrl =
      o.coverImageUrl === null ? null : (o.coverImageUrl as string).trim();
  }
  if ("phoneNumber" in o) {
    if (o.phoneNumber !== null && typeof o.phoneNumber !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "phoneNumber must be a string or null" },
        { status: 400 },
      );
    }
    payload.phoneNumber =
      o.phoneNumber === null ? null : (o.phoneNumber as string).trim();
  }
  if ("latitude" in o) {
    if (o.latitude === null) {
      payload.latitude = null;
    } else {
      const lat = Number(o.latitude);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        return NextResponse.json(
          { error: "invalid_body", message: "latitude must be a valid number between -90 and 90" },
          { status: 400 },
        );
      }
      payload.latitude = lat;
    }
  }
  if ("longitude" in o) {
    if (o.longitude === null) {
      payload.longitude = null;
    } else {
      const lon = Number(o.longitude);
      if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
        return NextResponse.json(
          { error: "invalid_body", message: "longitude must be a valid number between -180 and 180" },
          { status: 400 },
        );
      }
      payload.longitude = lon;
    }
  }
  if ("address" in o) {
    if (o.address === null) {
      payload.address = null;
    } else if (typeof o.address === "string") {
      const a = o.address.trim();
      if (a.length > 1000) {
        return NextResponse.json(
          { error: "invalid_body", message: "address must be at most 1000 characters" },
          { status: 400 },
        );
      }
      payload.address = a.length ? a : null;
    } else {
      return NextResponse.json(
        { error: "invalid_body", message: "address must be a string or null" },
        { status: 400 },
      );
    }
  }
  if ("translationLangs" in o) {
    if (!Array.isArray(o.translationLangs)) {
      return NextResponse.json(
        { error: "invalid_body", message: "translationLangs must be an array" },
        { status: 400 },
      );
    }
    const candidates = o.translationLangs.filter((x): x is string => typeof x === "string");
    const parsed = validateTranslationLangsInput(candidates);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: "invalid_body", message: parsed.message },
        { status: 400 },
      );
    }
    payload.translationLangs = parsed.value;
  }
  if ("posOrganizationId" in o) {
    if (o.posOrganizationId !== null && typeof o.posOrganizationId !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "posOrganizationId must be a string or null" },
        { status: 400 },
      );
    }
    const v =
      o.posOrganizationId === null ? null : (o.posOrganizationId as string).trim();
    payload.posOrganizationId = v?.length ? v : null;
  }
  if ("posTerminalGroupId" in o) {
    if (o.posTerminalGroupId !== null && typeof o.posTerminalGroupId !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "posTerminalGroupId must be a string or null" },
        { status: 400 },
      );
    }
    const v =
      o.posTerminalGroupId === null ? null : (o.posTerminalGroupId as string).trim();
    payload.posTerminalGroupId = v?.length ? v : null;
  }
  if ("posApiToken" in o) {
    if (o.posApiToken !== null && typeof o.posApiToken !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "posApiToken must be a string or null" },
        { status: 400 },
      );
    }
    const v = o.posApiToken === null ? null : (o.posApiToken as string).trim();
    if (v && v.length > 256) {
      return NextResponse.json(
        { error: "invalid_body", message: "posApiToken must be at most 256 characters" },
        { status: 400 },
      );
    }
    payload.posApiToken = v?.length ? v : null;
  }
  if ("externalMenuId" in o) {
    if (o.externalMenuId !== null && typeof o.externalMenuId !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "externalMenuId must be a string or null" },
        { status: 400 },
      );
    }
    const v =
      o.externalMenuId === null ? null : (o.externalMenuId as string).trim();
    if (v && v.length > 64) {
      return NextResponse.json(
        { error: "invalid_body", message: "externalMenuId must be at most 64 characters" },
        { status: 400 },
      );
    }
    payload.externalMenuId = v?.length ? v : null;
  }
  if ("chefAlertChatId" in o) {
    if (o.chefAlertChatId !== null && typeof o.chefAlertChatId !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "chefAlertChatId must be a string or null" },
        { status: 400 },
      );
    }
    const v = o.chefAlertChatId === null ? null : (o.chefAlertChatId as string).trim();
    payload.chefAlertChatId = v?.length ? v : null;
  }
  if ("instagramUrl" in o) {
    if (o.instagramUrl !== null && typeof o.instagramUrl !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "instagramUrl must be a string or null" },
        { status: 400 },
      );
    }
    const v = o.instagramUrl === null ? null : (o.instagramUrl as string).trim();
    if (v && v.length > 2048) {
      return NextResponse.json(
        { error: "invalid_body", message: "instagramUrl must be at most 2048 characters" },
        { status: 400 },
      );
    }
    payload.instagramUrl = v?.length ? v : null;
  }
  if ("twoGisUrl" in o) {
    if (o.twoGisUrl !== null && typeof o.twoGisUrl !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "twoGisUrl must be a string or null" },
        { status: 400 },
      );
    }
    const v = o.twoGisUrl === null ? null : (o.twoGisUrl as string).trim();
    if (v && v.length > 2048) {
      return NextResponse.json(
        { error: "invalid_body", message: "twoGisUrl must be at most 2048 characters" },
        { status: 400 },
      );
    }
    payload.twoGisUrl = v?.length ? v : null;
  }
  if ("twoGisExportCategoryIds" in o) {
    if (!Array.isArray(o.twoGisExportCategoryIds)) {
      return NextResponse.json(
        {
          error: "invalid_body",
          message: "twoGisExportCategoryIds must be an array of strings",
        },
        { status: 400 },
      );
    }
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const raw of o.twoGisExportCategoryIds) {
      if (typeof raw !== "string") {
        return NextResponse.json(
          {
            error: "invalid_body",
            message: "twoGisExportCategoryIds must be an array of strings",
          },
          { status: 400 },
        );
      }
      const id = raw.trim();
      if (!id.length || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    payload.twoGisExportCategoryIds = ids;
  }
  if ("ordersEnabled" in o) {
    if (typeof o.ordersEnabled !== "boolean") {
      return NextResponse.json(
        { error: "invalid_body", message: "ordersEnabled must be a boolean" },
        { status: 400 },
      );
    }
    payload.ordersEnabled = o.ordersEnabled;
  }
  if ("loyaltyPushEnabled" in o) {
    if (typeof o.loyaltyPushEnabled !== "boolean") {
      return NextResponse.json(
        {
          error: "invalid_body",
          message: "loyaltyPushEnabled must be a boolean",
        },
        { status: 400 },
      );
    }
    payload.loyaltyPushEnabled = o.loyaltyPushEnabled;
  }
  if ("serviceFeeEnabled" in o) {
    if (typeof o.serviceFeeEnabled !== "boolean") {
      return NextResponse.json(
        { error: "invalid_body", message: "serviceFeeEnabled must be a boolean" },
        { status: 400 },
      );
    }
    payload.serviceFeeEnabled = o.serviceFeeEnabled;
  }
  if ("serviceFeePercent" in o) {
    const percent = parseServiceFeePercentInput(o.serviceFeePercent);
    if (percent === null) {
      return NextResponse.json(
        {
          error: "invalid_body",
          message: "serviceFeePercent must be a number between 0 and 100",
        },
        { status: 400 },
      );
    }
    payload.serviceFeePercent = percent;
  }
  if ("customDomain" in o) {
    if (o.customDomain !== null && typeof o.customDomain !== "string") {
      return NextResponse.json(
        { error: "invalid_body", message: "customDomain must be a string or null" },
        { status: 400 },
      );
    }
    const v = o.customDomain === null ? null : (o.customDomain as string).trim();
    payload.customDomain = v?.length ? v : null;
  }

  if (
    payload.name === undefined &&
    payload.currency === undefined &&
    payload.timezone === undefined &&
    payload.logoUrl === undefined &&
    payload.qrCenterImageUrl === undefined &&
    payload.address === undefined &&
    payload.translationLangs === undefined &&
    payload.posOrganizationId === undefined &&
    payload.posTerminalGroupId === undefined &&
    payload.posApiToken === undefined &&
    payload.externalMenuId === undefined &&
    payload.chefAlertChatId === undefined &&
    payload.instagramUrl === undefined &&
    payload.twoGisUrl === undefined &&
    payload.twoGisExportCategoryIds === undefined &&
    payload.ordersEnabled === undefined &&
    payload.loyaltyPushEnabled === undefined &&
    payload.serviceFeeEnabled === undefined &&
    payload.serviceFeePercent === undefined &&
    payload.customDomain === undefined
  ) {
    return NextResponse.json(
      {
        error: "invalid_body",
        message:
          "at least one of name, currency, timezone, logoUrl, qrCenterImageUrl, address, translationLangs, posOrganizationId, posTerminalGroupId, posApiToken, externalMenuId, chefAlertChatId, instagramUrl, twoGisUrl, twoGisExportCategoryIds, ordersEnabled, loyaltyPushEnabled, serviceFeeEnabled, serviceFeePercent, customDomain is required",
      },
      { status: 400 },
    );
  }

  let oldDomain: string | null = null;
  if (payload.customDomain !== undefined) {
    const existing = await getLocationWithAuthServer(token, trimmedId, restaurantId);
    if (existing.ok && existing.data?.location) {
      oldDomain = existing.data.location.customDomain ?? null;
    }
  }

  const result = await updateLocationDetailsWithAuthServer(token, trimmedId, payload, restaurantId);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }

  if (payload.customDomain !== undefined) {
    try {
      await syncDeliveryDomainKV({
        oldDomain,
        newDomain: payload.customDomain,
        locationId: trimmedId,
      });
    } catch (err) {
      console.error("[PATCH location] failed to sync delivery domain KV:", err);
    }
  }

  const exportResult = await scheduleOrAwaitLocationPublicExport(token, trimmedId);
  if (!exportResult.ok) {
    console.error(
      "[PATCH location] location public export failed",
      trimmedId,
      exportResult.message,
    );
    if (isLocationExportStrict()) {
      return NextResponse.json(
        {
          ...result.data,
          error: "location_export_failed",
          message: exportResult.message,
          locationExport: { ok: false as const, message: exportResult.message },
        },
        { status: 503 },
      );
    }
  }

  void trackStaffMutation(PlatformEvent.LOCATION_UPDATED, { locationId: trimmedId });

  return NextResponse.json(
    {
      ...result.data,
      locationExport: toLocationExportApiField(exportResult),
    },
    { status: 200 },
  );
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ locationId: string }> },
) {
  const session = await getServerSession(authOptions);
  const token = session?.accessToken;
  if (!token) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const restaurantId = await getSelectedRestaurantIdFromCookies();

  const { locationId } = await ctx.params;
  const trimmedId = locationId?.trim();
  if (!trimmedId) {
    return NextResponse.json(
      { error: "invalid_body", message: "locationId is required" },
      { status: 400 },
    );
  }

  let existingDomain: string | null = null;
  const existing = await getLocationWithAuthServer(token, trimmedId, restaurantId);
  if (existing.ok && existing.data?.location?.customDomain) {
    existingDomain = existing.data.location.customDomain;
  }

  const result = await deleteLocationWithAuthServer(token, trimmedId, restaurantId);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }

  if (existingDomain) {
    try {
      await syncDeliveryDomainKV({
        oldDomain: existingDomain,
        newDomain: null,
        locationId: trimmedId,
      });
    } catch (err) {
      console.error("[DELETE location] failed to remove delivery domain KV:", err);
    }
  }

  const purgeResult = await purgeLocationPublicExportUrl(trimmedId);
  if (!purgeResult.ok) {
    console.error(
      "[DELETE location] location public export purge failed",
      trimmedId,
      purgeResult.message,
    );
    if (isLocationExportStrict()) {
      return NextResponse.json(
        {
          error: "location_export_failed",
          message: purgeResult.message,
        },
        { status: 503 },
      );
    }
  }

  void trackStaffMutation(PlatformEvent.LOCATION_DELETED, { locationId: trimmedId });

  return new NextResponse(null, { status: 204 });
}
