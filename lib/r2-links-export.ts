import {
  DeleteObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { brotliCompressSync } from "node:zlib";
import type { LinksPublicExport } from "@/lib/data/links-public-export";
import { createR2S3Client, getR2UploadConfig } from "@/lib/r2-upload";

/**
 * Deterministic object keys for guest-facing restaurant links snapshots.
 *
 * Bytes on R2 are **Brotli-compressed JSON** (same as location-public exports).
 * Example URL: `{R2_PUBLIC_BASE_URL}/links-public/v1/{restaurantId}.json`
 */
export function makeLinksPublicExportObjectKey(restaurantId: string): string {
  const safe = restaurantId.trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safe.length) {
    throw new Error("invalid restaurantId for links export object key");
  }
  return `links-public/v1/${safe}.json`;
}

export async function putLinksPublicExportToR2(
  restaurantId: string,
  payload: LinksPublicExport,
): Promise<{ objectKey: string; publicUrl: string }> {
  const config = getR2UploadConfig();
  const client = createR2S3Client(config);
  const objectKey = makeLinksPublicExportObjectKey(restaurantId);
  const jsonUtf8 = Buffer.from(JSON.stringify(payload), "utf8");
  const body = brotliCompressSync(jsonUtf8);
  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
      Body: body,
      ContentType: "application/json; charset=utf-8",
      ContentEncoding: "br",
      CacheControl: "public, max-age=60, s-maxage=60, must-revalidate",
    }),
  );
  return {
    objectKey,
    publicUrl: `${config.publicBaseUrl}/${objectKey}`,
  };
}

export async function deleteLinksPublicExportFromR2(
  restaurantId: string,
): Promise<{ objectKey: string; publicUrl: string }> {
  const config = getR2UploadConfig();
  const client = createR2S3Client(config);
  const objectKey = makeLinksPublicExportObjectKey(restaurantId);
  await client.send(
    new DeleteObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
    }),
  );
  return {
    objectKey,
    publicUrl: `${config.publicBaseUrl}/${objectKey}`,
  };
}
