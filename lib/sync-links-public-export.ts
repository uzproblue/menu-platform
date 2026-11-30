import { purgeCloudflareUrls } from "@/lib/cloudflare-cache";
import {
  buildLinksPublicExport,
  type LinksPublicExportSource,
} from "@/lib/data/links-public-export";
import { syncLinksDomainKV } from "@/lib/links-domain-kv";
import {
  deleteLinksPublicExportFromR2,
  makeLinksPublicExportObjectKey,
  putLinksPublicExportToR2,
} from "@/lib/r2-links-export";
import { getR2UploadConfig } from "@/lib/r2-upload";

export type LinksExportResult =
  | {
      ok: true;
      publicUrl: string;
      objectKey: string;
      purged: boolean;
      domainSync: { ok: boolean; syncedVia: string; message?: string };
    }
  | { ok: false; message: string };

export type SyncLinksPublicExportInput = LinksPublicExportSource & {
  customDomain: string | null;
  previousCustomDomain?: string | null;
};

/**
 * Publish (or remove) the public links snapshot and sync LINKS_DOMAINS KV.
 */
export async function syncAndPurgeLinksPublicExport(
  input: SyncLinksPublicExportInput,
): Promise<LinksExportResult> {
  try {
    const config = getR2UploadConfig();
    const objectKey = makeLinksPublicExportObjectKey(input.restaurantId);
    const publicUrl = `${config.publicBaseUrl}/${objectKey}`;

    if (!input.enabled) {
      try {
        await deleteLinksPublicExportFromR2(input.restaurantId);
      } catch (err) {
        console.warn("[syncAndPurgeLinksPublicExport] delete failed:", err);
      }
    } else {
      const payload = buildLinksPublicExport(input, config.publicBaseUrl);
      await putLinksPublicExportToR2(input.restaurantId, payload);
    }

    const purgeRes = await purgeCloudflareUrls([publicUrl]);

    const domainSync = await syncLinksDomainKV({
      oldDomain: input.previousCustomDomain ?? null,
      newDomain: input.customDomain,
      enabled: input.enabled,
      restaurantId: input.restaurantId,
      slug: input.slug,
    });

    return {
      ok: true,
      publicUrl,
      objectKey,
      purged: Boolean(purgeRes.ok),
      domainSync: {
        ok: domainSync.ok,
        syncedVia: domainSync.syncedVia,
        message: domainSync.message,
      },
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "links export failed",
    };
  }
}
