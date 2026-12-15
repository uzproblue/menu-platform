import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  getLocationMenuWithAuthServer,
  getLocationsWithAuthServer,
  getLocationWithAuthServer,
  getPublishedPromotionStoriesForLocationWithAuthServer,
  getRestaurantGuestMenuThemeWithAuthServer,
  patchLocationMenuExportWithAuthServer,
  syncCategoryTranslationsWithAuthServer,
  syncMenuItemTranslationsWithAuthServer,
} from "@/lib/auth-api";
import { normalizeGuestMenuThemeId } from "@/lib/guest-menu-theme";
import { getSelectedRestaurantIdFromCookies } from "@/lib/restaurant-context";
import { purgeCloudflareUrls } from "@/lib/cloudflare-cache";
import {
  buildLocationPublicExport,
  expandPromotionStoriesForExport,
  LOCATION_PUBLIC_EXPORT_SCHEMA_VERSION,
  type LocationPublicExport,
} from "@/lib/data/location-public-export";
import {
  getLocationPublicExportFromR2,
  makeLocationPublicExportObjectKey,
  putLocationPublicExportToR2,
} from "@/lib/r2-location-export";
import { getR2UploadConfig } from "@/lib/r2-upload";
import {
  EMPTY_CATALOG_PIPELINE_OPTIONS,
  mergeCatalogPipelineOptions,
  postCatalogOptionsForCategory,
  postCatalogOptionsForMenuItem,
  type PostCatalogChangeOptions,
} from "@/lib/catalog-pipeline-options";
import { PlatformEvent, trackStaffMutation } from "@/lib/analytics/server";
import {
  createLocationExportCoalescer,
  type LocationExportMode,
} from "@/lib/location-export-coalesce";

export {
  postCatalogOptionsForCategory,
  postCatalogOptionsForMenuItem,
  type PostCatalogChangeOptions,
} from "@/lib/catalog-pipeline-options";

export type { LocationExportMode } from "@/lib/location-export-coalesce";

/** Result of Cloudflare CDN purge for the public snapshot URL(s). */
export type LocationSnapshotPurgeDetail = {
  /** URLs sent to Cloudflare `purge_cache` (canonical + any `LOCATION_EXPORT_PURGE_EXTRA_BASES`). */
  urls: string[];
  /** True when purge API succeeded for all URLs. */
  purgeOk: boolean;
  /** True when credentials were missing and purge was not attempted. */
  skipped: boolean;
  message?: string;
};

export type LocationExportResult =
  | {
      ok: true;
      publicUrl: string;
      objectKey: string;
      purge: LocationSnapshotPurgeDetail;
      /** Set when export runs on `ctx.waitUntil` and outcome is not yet known. */
      deferred?: boolean;
    }
  | { ok: false; message: string };

const RESTAURANT_EXPORT_DEBOUNCE_MS = 3_000;

type PendingCatalogPipeline = {
  options: PostCatalogChangeOptions;
  /** Bumped on each schedule; runner sleeps until generation is stable. */
  generation: number;
  restaurantId?: string;
};

/** Debounced translation + export per access token (absorbs rapid saves/retries). */
const pendingCatalogPipelines = new Map<string, PendingCatalogPipeline>();

/** One debounce+pipeline runner per token; kept alive via ctx.waitUntil on Workers. */
const catalogPipelineRunners = new Set<string>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeDeferredBatchExportResult(): SyncAndPurgeAllLocationExportsResult {
  return {
    ok: true,
    total: 0,
    succeeded: 0,
    failed: 0,
    failures: [],
    deferred: true,
  };
}

/** Comma-separated origins (no path), same object key appended — e.g. guest `MENU_PUBLIC_BASE_URL` if it differs from `R2_PUBLIC_BASE_URL`. */
function parseLocationExportPurgeExtraBases(): string[] {
  const raw = process.env.LOCATION_EXPORT_PURGE_EXTRA_BASES?.trim() ?? "";
  if (!raw.length) return [];
  return raw
    .split(/[,]+/)
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

export function buildLocationSnapshotPurgeUrls(
  publicUrl: string,
  objectKey: string,
): string[] {
  const urls = new Set<string>();
  urls.add(publicUrl.trim());
  for (const base of parseLocationExportPurgeExtraBases()) {
    urls.add(`${base}/${objectKey}`);
  }
  return [...urls];
}

function logPurgeOutcome(
  context: string,
  detail: LocationSnapshotPurgeDetail,
): void {
  if (detail.skipped) {
    console.warn(
      `[${context}] Cloudflare CDN purge skipped — guest menus may stay stale up to Cache-Control max-age/s-maxage. Set CLOUDFLARE_ZONE_ID and CLOUDFLARE_API_TOKEN on menu-platform; align MENU_PUBLIC_BASE_URL with R2_PUBLIC_BASE_URL or set LOCATION_EXPORT_PURGE_EXTRA_BASES.`,
      { urls: detail.urls },
    );
    return;
  }
  if (!detail.purgeOk) {
    console.warn(`[${context}] Cloudflare CDN purge failed`, {
      urls: detail.urls,
      message: detail.message,
    });
    return;
  }
  console.info(`[${context}] Cloudflare CDN purge ok`, { urls: detail.urls });
}

export type SyncAndPurgeAllLocationExportsResult = {
  ok: boolean;
  total: number;
  succeeded: number;
  failed: number;
  failures: Array<{ locationId: string; message: string }>;
  /** Set when the batch was scheduled on `ctx.waitUntil` (non-strict Workers); counts are placeholders. */
  deferred?: boolean;
  /**
   * Aggregated CDN purge outcome when the batch awaited real exports.
   * `skipped` means credentials were missing; `purgeOk` is false when any purge failed.
   */
  purge?: { skipped: boolean; purgeOk: boolean };
};

/**
 * Refreshes every location's public R2 export after a catalog change.
 * On Cloudflare with `LOCATION_EXPORT_STRICT` off (default), runs in the background so the
 * HTTP handler can return before the batch finishes — avoids Worker wall-clock timeouts that
 * surface in the browser as "Failed to fetch" / generic network errors.
 */
function makeDeferredLocationExportResult(
  locationId: string,
): Extract<LocationExportResult, { ok: true }> {
  const config = getR2UploadConfig();
  const objectKey = makeLocationPublicExportObjectKey(locationId);
  const publicUrl = `${config.publicBaseUrl}/${objectKey}`;
  return {
    ok: true,
    publicUrl,
    objectKey,
    deferred: true,
    purge: {
      urls: buildLocationSnapshotPurgeUrls(publicUrl, objectKey),
      purgeOk: false,
      skipped: true,
    },
  };
}

/**
 * One export+purge per `locationId` at a time. Concurrent callers mark pending
 * intent (dirty retry) instead of dropping their mode; the shared promise
 * resolves only after pending work has been drained.
 */
const coalescedLocationExport = createLocationExportCoalescer<LocationExportResult>(
  (args) =>
    syncAndPurgeLocationPublicExport(
      args.accessToken,
      args.locationId,
      args.mode,
      args.explicitRestaurantId,
    ),
);

function coalescedSyncAndPurgeLocationPublicExport(
  accessToken: string,
  locationId: string,
  mode: LocationExportMode = { kind: "full" },
  explicitRestaurantId?: string,
): Promise<LocationExportResult> {
  return coalescedLocationExport({
    accessToken,
    locationId,
    mode,
    explicitRestaurantId,
  });
}

/**
 * Refreshes one location's public R2 export after a menu change.
 * Default: `ctx.waitUntil` + single-flight coalescing so rapid toggles do not run N parallel exports.
 */
export async function scheduleOrAwaitLocationPublicExport(
  accessToken: string,
  locationId: string,
  mode: LocationExportMode = { kind: "full" },
  explicitRestaurantId?: string,
): Promise<LocationExportResult> {
  void trackStaffMutation(PlatformEvent.PIPELINE_LOCATION_EXPORT_SCHEDULED, {
    locationId,
    exportMode: mode.kind,
  });

  if (isLocationExportStrict()) {
    return coalescedSyncAndPurgeLocationPublicExport(
      accessToken,
      locationId,
      mode,
      explicitRestaurantId,
    );
  }

  const exportWork = coalescedSyncAndPurgeLocationPublicExport(
    accessToken,
    locationId,
    mode,
    explicitRestaurantId,
  ).catch((err) => {
    console.error(
      "[scheduleOrAwaitLocationPublicExport] background sync failed",
      locationId,
      err,
    );
    return {
      ok: false,
      message: err instanceof Error ? err.message : "location_export_failed",
    } satisfies LocationExportResult;
  });

  try {
    const { ctx } = getCloudflareContext();
    ctx.waitUntil(exportWork);
    return makeDeferredLocationExportResult(locationId);
  } catch {
    /* `next dev` or non-Workers: no execution context */
  }

  return exportWork;
}

async function runCatalogChangePipeline(
  accessToken: string,
  options: PostCatalogChangeOptions,
  explicitRestaurantId?: string,
): Promise<SyncAndPurgeAllLocationExportsResult> {
  const restaurantId =
    explicitRestaurantId ||
    (await getSelectedRestaurantIdFromCookies().catch(() => undefined));

  await Promise.all([
    ...options.itemIdsToSync.map(async (itemId) => {
      const syncRes = await syncMenuItemTranslationsWithAuthServer(
        accessToken,
        itemId,
        restaurantId,
      );
      if (!syncRes.ok) {
        console.error(
          "[runCatalogChangePipeline] menu item translation sync failed",
          itemId,
          syncRes.error,
          syncRes.message,
        );
      } else if (syncRes.data.meta?.skippedReason === "unconfigured") {
        console.error(
          "[runCatalogChangePipeline] menu item translation sync skipped — set CF_AI_GATEWAY_* on menu-server (dynamic route: BASE_URL, DYNAMIC_ROUTE, TOKEN)",
          itemId,
        );
      } else if ((syncRes.data.meta?.written ?? syncRes.data.translations.length) === 0) {
        console.warn(
          "[runCatalogChangePipeline] menu item translation sync returned no rows",
          itemId,
          syncRes.data.meta?.skippedReason,
        );
      }
    }),
    ...options.categoryIdsToSync.map(async (categoryId) => {
      const syncRes = await syncCategoryTranslationsWithAuthServer(
        accessToken,
        categoryId,
        restaurantId,
      );
      if (!syncRes.ok) {
        console.error(
          "[runCatalogChangePipeline] category translation sync failed",
          categoryId,
          syncRes.error,
          syncRes.message,
        );
      } else if (syncRes.data.meta?.skippedReason === "unconfigured") {
        console.error(
          "[runCatalogChangePipeline] category translation sync skipped — set CF_AI_GATEWAY_* on menu-server (dynamic route: BASE_URL, DYNAMIC_ROUTE, TOKEN)",
          categoryId,
        );
      }
    }),
  ]);

  const exportResult = await syncAndPurgeAllRestaurantLocationExports(
    accessToken,
    4,
    restaurantId,
  );
  if (!exportResult.ok) {
    console.error(
      "[runCatalogChangePipeline] restaurant location export batch failed",
      exportResult.failures,
    );
  }
  return exportResult;
}

/**
 * Trailing-edge debounce, then translation sync + location export. Loops while saves
 * arrive during an in-flight pipeline (merged via pendingCatalogPipelines).
 */
async function catalogPipelineRunner(accessToken: string): Promise<void> {
  try {
    for (;;) {
      let options: PostCatalogChangeOptions | null = null;
      let restaurantId: string | undefined = undefined;

      while (pendingCatalogPipelines.has(accessToken)) {
        const entry = pendingCatalogPipelines.get(accessToken)!;
        const generation = entry.generation;
        await sleep(RESTAURANT_EXPORT_DEBOUNCE_MS);

        const state = pendingCatalogPipelines.get(accessToken);
        if (!state || state.generation !== generation) {
          continue;
        }

        options = state.options;
        restaurantId = state.restaurantId;
        pendingCatalogPipelines.delete(accessToken);
        break;
      }

      if (!options) return;

      await runCatalogChangePipeline(accessToken, options, restaurantId);

      if (!pendingCatalogPipelines.has(accessToken)) return;
    }
  } catch (err) {
    console.error("[catalogPipelineRunner] pipeline failed", err);
  } finally {
    catalogPipelineRunners.delete(accessToken);
    if (pendingCatalogPipelines.has(accessToken)) {
      armCatalogPipelineRunner(accessToken);
    }
  }
}

/** Registers the runner under ctx.waitUntil so the debounce delay survives the HTTP response on Workers. */
function armCatalogPipelineRunner(accessToken: string): void {
  if (catalogPipelineRunners.has(accessToken)) return;
  catalogPipelineRunners.add(accessToken);

  const work = catalogPipelineRunner(accessToken);

  try {
    const { ctx } = getCloudflareContext();
    ctx.waitUntil(work);
  } catch {
    void work;
  }
}

/**
 * After a global catalog write: optionally retranslate (Gemini), then refresh all location R2 snapshots.
 * Default: debounced + `ctx.waitUntil` so HTTP handlers return quickly.
 */
export async function schedulePostCatalogChangePipeline(
  accessToken: string,
  options: PostCatalogChangeOptions,
  explicitRestaurantId?: string,
): Promise<SyncAndPurgeAllLocationExportsResult> {
  void trackStaffMutation(PlatformEvent.PIPELINE_CATALOG_CHANGE_SCHEDULED, {
    itemIdsToSync: options.itemIdsToSync.length,
    categoryIdsToSync: options.categoryIdsToSync.length,
  });

  const restaurantId =
    explicitRestaurantId ||
    (await getSelectedRestaurantIdFromCookies().catch(() => undefined));

  if (isLocationExportStrict()) {
    return runCatalogChangePipeline(accessToken, options, restaurantId);
  }

  const existing = pendingCatalogPipelines.get(accessToken);
  const merged = existing
    ? mergeCatalogPipelineOptions(existing.options, options)
    : options;

  pendingCatalogPipelines.set(accessToken, {
    options: merged,
    generation: (existing?.generation ?? 0) + 1,
    restaurantId: restaurantId ?? existing?.restaurantId,
  });

  armCatalogPipelineRunner(accessToken);
  return makeDeferredBatchExportResult();
}

export async function scheduleOrAwaitAllRestaurantLocationExports(
  accessToken: string,
  explicitRestaurantId?: string,
): Promise<SyncAndPurgeAllLocationExportsResult> {
  void trackStaffMutation(PlatformEvent.PIPELINE_ALL_LOCATIONS_EXPORT_SCHEDULED);

  return schedulePostCatalogChangePipeline(
    accessToken,
    EMPTY_CATALOG_PIPELINE_OPTIONS,
    explicitRestaurantId,
  );
}

/**
 * Fetches latest location + published menu from the auth API and uploads the public menu snapshot
 * to R2 as Brotli-compressed JSON (`Content-Encoding: br`).
 */
export async function syncLocationPublicExportToR2(
  accessToken: string,
  locationId: string,
  mode: LocationExportMode = { kind: "full" },
  explicitRestaurantId?: string,
): Promise<
  | { ok: true; publicUrl: string; objectKey: string }
  | { ok: false; message: string }
> {
  const restaurantId =
    explicitRestaurantId ||
    (await getSelectedRestaurantIdFromCookies().catch(() => undefined));
  const r2Config = getR2UploadConfig();

  let payload: LocationPublicExport | undefined;

  if (
    mode.kind === "availability_patch" &&
    mode.changes.length > 0
  ) {
    const snapshot = await getLocationPublicExportFromR2(locationId);
    if (snapshot) {
      const patchRes = await patchLocationMenuExportWithAuthServer(
        accessToken,
        locationId,
        {
          snapshot,
          changes: mode.changes.map((c) => ({
            menuItemId: c.menuItemId,
            nextEnabled: c.enabled,
          })),
          publicBaseUrl: r2Config.publicBaseUrl,
        },
        restaurantId,
      );
      if (patchRes.ok) {
        payload = patchRes.data.export as LocationPublicExport;
        // availability_patch preserves stale promotionStories; refresh so
        // newly enabled items can unlock stories (and disables can drop them).
        // Always bump schema/exportedAt so patch writes match full-export metadata.
        const storiesRes = await getPublishedPromotionStoriesForLocationWithAuthServer(
          accessToken,
          locationId,
          restaurantId,
          { forExport: true },
        );
        if (storiesRes.ok) {
          payload = {
            ...payload,
            schemaVersion: LOCATION_PUBLIC_EXPORT_SCHEMA_VERSION,
            exportedAt: new Date().toISOString(),
            guestMenuThemeId: normalizeGuestMenuThemeId(payload.guestMenuThemeId),
            promotionStories: expandPromotionStoriesForExport(
              storiesRes.data.stories,
              r2Config.publicBaseUrl,
            ),
          };
        } else {
          console.warn(
            "[syncLocationPublicExportToR2] published promotion stories refresh after patch failed",
            locationId,
            storiesRes.message ?? storiesRes.error,
          );
          payload = {
            ...payload,
            schemaVersion: LOCATION_PUBLIC_EXPORT_SCHEMA_VERSION,
            exportedAt: new Date().toISOString(),
            guestMenuThemeId: normalizeGuestMenuThemeId(payload.guestMenuThemeId),
          };
        }
      } else {
        console.warn(
          "[syncLocationPublicExportToR2] patch failed, falling back to full export",
          locationId,
          patchRes.message ?? patchRes.error,
        );
        mode = { kind: "full" };
      }
    } else {
      mode = { kind: "full" };
    }
  }

  if (!payload) {
    const [locRes, menuRes, storiesRes] = await Promise.all([
      getLocationWithAuthServer(accessToken, locationId, restaurantId),
      getLocationMenuWithAuthServer(accessToken, locationId, restaurantId, {
        fresh: true,
      }),
      getPublishedPromotionStoriesForLocationWithAuthServer(
        accessToken,
        locationId,
        restaurantId,
        { forExport: true },
      ),
    ]);

    if (!locRes.ok) {
      return {
        ok: false,
        message: locRes.message ?? locRes.error ?? "location_fetch_failed",
      };
    }
    if (!menuRes.ok) {
      return {
        ok: false,
        message: menuRes.message ?? menuRes.error ?? "menu_fetch_failed",
      };
    }
    if (!storiesRes.ok) {
      console.warn(
        "[syncLocationPublicExportToR2] published promotion stories fetch failed",
        locationId,
        storiesRes.message ?? storiesRes.error,
      );
    }

    const themeRestaurantId = restaurantId || menuRes.data.restaurantId;
    let guestMenuThemeId = "default";
    if (themeRestaurantId) {
      const themeRes = await getRestaurantGuestMenuThemeWithAuthServer(
        accessToken,
        themeRestaurantId,
      );
      if (themeRes.ok) {
        guestMenuThemeId = normalizeGuestMenuThemeId(themeRes.data.guestMenuThemeId);
      }
    }

    payload = buildLocationPublicExport(
      locRes.data.location,
      menuRes.data,
      r2Config.publicBaseUrl,
      storiesRes.ok ? storiesRes.data.stories : [],
      guestMenuThemeId,
    );
  }

  try {
    const { publicUrl, objectKey } = await putLocationPublicExportToR2(
      locationId,
      payload!,
    );
    return { ok: true, publicUrl, objectKey };
  } catch (e) {
    const message =
      e instanceof Error ? e.message : "location_export_upload_failed";
    return { ok: false, message };
  }
}

export async function syncAndPurgeLocationPublicExport(
  accessToken: string,
  locationId: string,
  mode: LocationExportMode = { kind: "full" },
  explicitRestaurantId?: string,
): Promise<LocationExportResult> {
  const syncRes = await syncLocationPublicExportToR2(
    accessToken,
    locationId,
    mode,
    explicitRestaurantId,
  );
  if (!syncRes.ok) {
    return syncRes;
  }

  const urls = buildLocationSnapshotPurgeUrls(syncRes.publicUrl, syncRes.objectKey);
  const purgeRes = await purgeCloudflareUrls(urls);

  // R2 already has the new snapshot. CDN purge must not fail the export/refresh.
  const purge: LocationSnapshotPurgeDetail = {
    urls,
    purgeOk: purgeRes.ok,
    skipped: !purgeRes.ok ? Boolean(purgeRes.skipped) : false,
    message: !purgeRes.ok ? purgeRes.message : undefined,
  };

  logPurgeOutcome("syncAndPurgeLocationPublicExport", purge);

  return { ok: true, publicUrl: syncRes.publicUrl, objectKey: syncRes.objectKey, purge };
}

export async function purgeLocationPublicExportUrl(
  locationId: string,
): Promise<
  | { ok: true; purge: LocationSnapshotPurgeDetail }
  | { ok: false; message: string; skipped?: boolean; purge?: LocationSnapshotPurgeDetail }
> {
  try {
    const config = getR2UploadConfig();
    const objectKey = makeLocationPublicExportObjectKey(locationId);
    const publicUrl = `${config.publicBaseUrl}/${objectKey}`;
    const urls = buildLocationSnapshotPurgeUrls(publicUrl, objectKey);
    const purgeRes = await purgeCloudflareUrls(urls);
    const purge: LocationSnapshotPurgeDetail = {
      urls,
      purgeOk: purgeRes.ok,
      skipped: !purgeRes.ok ? Boolean(purgeRes.skipped) : false,
      message: !purgeRes.ok ? purgeRes.message : undefined,
    };

    if (!purgeRes.ok && !purge.skipped) {
      logPurgeOutcome("purgeLocationPublicExportUrl", purge);
      return { ok: false, message: purge.message ?? "purge_failed", purge };
    }

    logPurgeOutcome("purgeLocationPublicExportUrl", purge);
    return { ok: true, purge };
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof Error ? e.message : "location_export_purge_build_failed",
    };
  }
}

export async function syncAndPurgeAllRestaurantLocationExports(
  accessToken: string,
  concurrency = 4,
  explicitRestaurantId?: string,
): Promise<SyncAndPurgeAllLocationExportsResult> {
  const restaurantId =
    explicitRestaurantId ||
    (await getSelectedRestaurantIdFromCookies().catch(() => undefined));
  const locationsRes = await getLocationsWithAuthServer(accessToken, restaurantId);
  if (!locationsRes.ok) {
    return {
      ok: false,
      total: 0,
      succeeded: 0,
      failed: 1,
      failures: [
        {
          locationId: "*",
          message:
            locationsRes.message ??
            locationsRes.error ??
            "locations_fetch_failed",
        },
      ],
    };
  }

  const locationIds = locationsRes.data.locations.map((location) => location.id);
  const total = locationIds.length;
  const failures: Array<{ locationId: string; message: string }> = [];
  let succeeded = 0;

  const workerCount = Math.min(
    Math.max(1, Math.floor(concurrency) || 1),
    Math.max(1, total),
  );

  let cursor = 0;

  async function worker(): Promise<void> {
    while (true) {
      const current = cursor;
      cursor += 1;
      if (current >= total) return;

      const locationId = locationIds[current];
      const result = await coalescedSyncAndPurgeLocationPublicExport(
        accessToken,
        locationId,
        { kind: "full" },
        restaurantId,
      );

      if (result.ok) {
        succeeded += 1;
      } else {
        failures.push({ locationId, message: result.message });
      }
    }
  }

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      await worker();
    }),
  );

  const failed = failures.length;
  return {
    ok: failed === 0,
    total,
    succeeded,
    failed,
    failures,
  };
}

/**
 * Await a full public-menu export + CDN purge for specific locations.
 * Used by promotion-story saves so guest JSON updates before the HTTP response returns.
 */
export async function syncAndPurgeLocationIds(
  accessToken: string,
  locationIds: string[],
  concurrency = 4,
  explicitRestaurantId?: string,
): Promise<SyncAndPurgeAllLocationExportsResult> {
  const restaurantId =
    explicitRestaurantId ||
    (await getSelectedRestaurantIdFromCookies().catch(() => undefined));
  const unique = [
    ...new Set(locationIds.map((id) => id.trim()).filter((id) => id.length > 0)),
  ];
  const total = unique.length;
  if (total === 0) {
    return {
      ok: true,
      total: 0,
      succeeded: 0,
      failed: 0,
      failures: [],
      purge: { skipped: false, purgeOk: true },
    };
  }

  const failures: Array<{ locationId: string; message: string }> = [];
  let succeeded = 0;
  let purgeSkipped = false;
  let purgeFailed = false;

  const workerCount = Math.min(Math.max(1, Math.floor(concurrency) || 1), total);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (true) {
      const current = cursor;
      cursor += 1;
      if (current >= total) return;

      const locationId = unique[current]!;
      const result = await coalescedSyncAndPurgeLocationPublicExport(
        accessToken,
        locationId,
        { kind: "full" },
        restaurantId,
      );

      if (!result.ok) {
        failures.push({ locationId, message: result.message });
        if (result.message === "purge_failed" || /purge/i.test(result.message)) {
          purgeFailed = true;
        }
        continue;
      }

      succeeded += 1;
      if (result.purge.skipped) purgeSkipped = true;
      if (!result.purge.purgeOk) purgeFailed = true;
    }
  }

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      await worker();
    }),
  );

  const failed = failures.length;
  return {
    ok: failed === 0,
    total,
    succeeded,
    failed,
    failures,
    purge: {
      skipped: purgeSkipped,
      purgeOk: !purgeSkipped && !purgeFailed,
    },
  };
}

export function isLocationExportStrict(): boolean {
  const v = process.env.LOCATION_EXPORT_STRICT?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/** Shape for `locationExport` on settings API JSON responses. */
export function toLocationExportApiField(
  result: LocationExportResult,
  extras?: { exportedAt?: string | null },
):
  | {
      ok: true;
      publicUrl: string;
      purge: LocationSnapshotPurgeDetail;
      exportedAt?: string;
    }
  | { ok: false; message: string } {
  if (result.ok) {
    const exportedAt = extras?.exportedAt?.trim();
    return {
      ok: true,
      publicUrl: result.publicUrl,
      purge: result.purge,
      ...(exportedAt ? { exportedAt } : {}),
    };
  }
  return { ok: false, message: result.message };
}

/** Read guest CDN snapshot `exportedAt` from R2 (null if missing). */
export async function readLocationPublicExportExportedAt(
  locationId: string,
): Promise<string | null> {
  try {
    const snapshot = await getLocationPublicExportFromR2(locationId);
    const at = snapshot?.exportedAt?.trim();
    return at?.length ? at : null;
  } catch (err) {
    console.warn("[readLocationPublicExportExportedAt] failed", locationId, err);
    return null;
  }
}
