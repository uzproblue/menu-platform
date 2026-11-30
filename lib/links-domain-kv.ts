import { getCloudflareContext } from "@opennextjs/cloudflare";

interface KvNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

interface PlatformCloudflareEnv {
  LINKS_DOMAINS?: KvNamespace;
}

export function sanitizeLinksDomain(domain?: string | null): string | null {
  if (!domain || typeof domain !== "string") return null;
  let clean = domain.trim().toLowerCase();
  clean = clean.replace(/^https?:\/\//, "");
  clean = clean.split("/")[0].split(":")[0];
  clean = clean.replace(/[^a-z0-9.-]/g, "");
  return clean.length > 0 ? clean : null;
}

export function linksSlugKvKey(slug: string): string {
  return `slug:${slug.trim().toLowerCase()}`;
}

export interface SyncLinksDomainParams {
  oldDomain?: string | null;
  newDomain?: string | null;
  /** When page is disabled, clear domain mapping even if newDomain is set. */
  enabled: boolean;
  restaurantId: string;
  /** Keep shared-host /{slug} resolution in sync. */
  slug: string;
  previousSlug?: string | null;
}

export interface SyncLinksDomainResult {
  ok: boolean;
  syncedVia: "kv_binding" | "cloudflare_api" | "dev_simulated";
  message?: string;
}

async function kvPut(
  kv: KvNamespace,
  key: string,
  value: string,
): Promise<void> {
  await kv.put(key, value);
}

async function kvDelete(kv: KvNamespace, key: string): Promise<void> {
  await kv.delete(key).catch(() => {});
}

/**
 * Synchronizes custom domain + slug mappings in the Cloudflare KV LINKS_DOMAINS namespace.
 * - host / www.host → restaurantId
 * - slug:{slug} → restaurantId (for shared-host path routing)
 */
export async function syncLinksDomainKV({
  oldDomain,
  newDomain,
  enabled,
  restaurantId,
  slug,
  previousSlug,
}: SyncLinksDomainParams): Promise<SyncLinksDomainResult> {
  const oldClean = sanitizeLinksDomain(oldDomain);
  const newClean = enabled ? sanitizeLinksDomain(newDomain) : null;
  const safeRestaurantId = restaurantId.trim();
  const safeSlug = slug.trim().toLowerCase();
  const prevSlug = previousSlug?.trim().toLowerCase() || null;

  // 1. Try native Cloudflare Worker KV binding
  try {
    const { env } = getCloudflareContext();
    const cfEnv = env as PlatformCloudflareEnv;
    if (cfEnv?.LINKS_DOMAINS) {
      const kv = cfEnv.LINKS_DOMAINS;

      if (oldClean && oldClean !== newClean) {
        await kvDelete(kv, oldClean);
        if (!oldClean.startsWith("www.")) {
          await kvDelete(kv, `www.${oldClean}`);
        }
      }

      if (newClean) {
        await kvPut(kv, newClean, safeRestaurantId);
        if (!newClean.startsWith("www.")) {
          await kvPut(kv, `www.${newClean}`, safeRestaurantId);
        }
      }

      if (prevSlug && prevSlug !== safeSlug) {
        await kvDelete(kv, linksSlugKvKey(prevSlug));
      }
      if (enabled && safeSlug) {
        await kvPut(kv, linksSlugKvKey(safeSlug), safeRestaurantId);
      } else if (safeSlug) {
        await kvDelete(kv, linksSlugKvKey(safeSlug));
      }

      return { ok: true, syncedVia: "kv_binding" };
    }
  } catch {
    /* Not in Worker runtime context (e.g. running in Node next dev) */
  }

  // 2. Try Cloudflare REST API fallback
  const apiToken =
    process.env.CLOUDFLARE_API_TOKEN?.trim() ||
    process.env.CF_API_TOKEN?.trim();
  const accountId =
    process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ||
    process.env.CF_ACCOUNT_ID?.trim();
  const kvNamespaceId =
    process.env.LINKS_DOMAINS_KV_ID?.trim() ||
    "a1b746a188924bc09c9428b103e2f781";

  if (apiToken && accountId && kvNamespaceId) {
    try {
      const baseUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces/${kvNamespaceId}/values`;

      const apiDelete = async (key: string) => {
        await fetch(`${baseUrl}/${encodeURIComponent(key)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${apiToken}` },
        }).catch(() => {});
      };
      const apiPut = async (key: string, value: string) => {
        await fetch(`${baseUrl}/${encodeURIComponent(key)}`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "text/plain",
          },
          body: value,
        });
      };

      if (oldClean && oldClean !== newClean) {
        await apiDelete(oldClean);
        if (!oldClean.startsWith("www.")) {
          await apiDelete(`www.${oldClean}`);
        }
      }

      if (newClean) {
        await apiPut(newClean, safeRestaurantId);
        if (!newClean.startsWith("www.")) {
          await apiPut(`www.${newClean}`, safeRestaurantId);
        }
      }

      if (prevSlug && prevSlug !== safeSlug) {
        await apiDelete(linksSlugKvKey(prevSlug));
      }
      if (enabled && safeSlug) {
        await apiPut(linksSlugKvKey(safeSlug), safeRestaurantId);
      } else if (safeSlug) {
        await apiDelete(linksSlugKvKey(safeSlug));
      }

      return { ok: true, syncedVia: "cloudflare_api" };
    } catch (err) {
      console.error("[syncLinksDomainKV] Cloudflare API error:", err);
      return {
        ok: false,
        syncedVia: "cloudflare_api",
        message: err instanceof Error ? err.message : "Cloudflare API request failed",
      };
    }
  }

  // 3. Fallback for local development
  console.info(
    `[syncLinksDomainKV dev] domain "${newClean || "(none)"}" slug "${safeSlug}" -> "${safeRestaurantId}" enabled=${enabled}`,
  );
  return { ok: true, syncedVia: "dev_simulated" };
}
