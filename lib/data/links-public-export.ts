import { expandR2AssetToPublicUrl } from "@/lib/r2-object-key";

export const LINKS_PUBLIC_EXPORT_SCHEMA_VERSION = 2 as const;

export type LinksPublicExportTranslation = {
  lang: string;
  title: string;
  bio: string;
};

export type LinksPublicExportLinkTranslation = {
  lang: string;
  title: string;
};

export type LinksPublicExportLink = {
  id: string;
  title: string;
  url: string;
  translations: LinksPublicExportLinkTranslation[];
};

/**
 * Public snapshot written to R2 after link-page save. Safe for anonymous guests.
 */
export type LinksPublicExport = {
  schemaVersion: typeof LINKS_PUBLIC_EXPORT_SCHEMA_VERSION;
  exportedAt: string;
  restaurantId: string;
  slug: string;
  enabled: boolean;
  title: string;
  bio: string;
  avatarUrl: string | null;
  themeId: string;
  translationLangs: string[];
  translations: LinksPublicExportTranslation[];
  links: LinksPublicExportLink[];
};

export type LinksPublicExportSource = {
  restaurantId: string;
  slug: string;
  enabled: boolean;
  title: string;
  bio: string;
  avatarUrl: string | null;
  themeId: string;
  translationLangs?: string[];
  translations?: LinksPublicExportTranslation[];
  links: Array<{
    id: string;
    title: string;
    url: string;
    enabled?: boolean;
    translations?: LinksPublicExportLinkTranslation[];
  }>;
};

export function buildLinksPublicExport(
  source: LinksPublicExportSource,
  publicBaseUrl: string,
): LinksPublicExport {
  const avatarExpanded =
    expandR2AssetToPublicUrl(source.avatarUrl, publicBaseUrl) ??
    source.avatarUrl;

  return {
    schemaVersion: LINKS_PUBLIC_EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    restaurantId: source.restaurantId,
    slug: source.slug,
    enabled: Boolean(source.enabled),
    title: source.title ?? "",
    bio: source.bio ?? "",
    avatarUrl: avatarExpanded?.trim() ? avatarExpanded.trim() : null,
    themeId: source.themeId,
    translationLangs: (source.translationLangs ?? [])
      .map((l) => l.trim().toUpperCase())
      .filter(Boolean),
    translations: (source.translations ?? [])
      .filter((t) => t.lang?.trim() && (t.title?.trim() || t.bio?.trim()))
      .map((t) => ({
        lang: t.lang.trim().toUpperCase(),
        title: (t.title ?? "").trim(),
        bio: (t.bio ?? "").trim(),
      })),
    links: (source.links ?? [])
      .filter((l) => l.enabled !== false && l.title?.trim() && l.url?.trim())
      .map((l) => ({
        id: l.id,
        title: l.title.trim(),
        url: l.url.trim(),
        translations: (l.translations ?? [])
          .filter((t) => t.lang?.trim() && t.title?.trim())
          .map((t) => ({
            lang: t.lang.trim().toUpperCase(),
            title: t.title.trim(),
          })),
      })),
  };
}
