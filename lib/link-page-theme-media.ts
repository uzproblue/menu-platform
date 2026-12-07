/** Shared (client + server safe) types for Max Cream / theme-pack media. */

export const LINK_PAGE_THEME_TILE_IMAGES_MAX = 3;

export type LinkPageThemeMedia = {
  heroImageUrl: string | null;
  featureImageUrl: string | null;
  introVideoUrl: string | null;
  /** Up to LINK_PAGE_THEME_TILE_IMAGES_MAX carousel fallback images. */
  tileImageUrls: string[];
};

export function emptyLinkPageThemeMedia(): LinkPageThemeMedia {
  return {
    heroImageUrl: null,
    featureImageUrl: null,
    introVideoUrl: null,
    tileImageUrls: [],
  };
}

export function normalizeLinkPageThemeMedia(
  raw: Partial<LinkPageThemeMedia> | null | undefined,
): LinkPageThemeMedia {
  const base = emptyLinkPageThemeMedia();
  if (!raw || typeof raw !== "object") return base;
  return {
    heroImageUrl: raw.heroImageUrl?.trim() ? raw.heroImageUrl.trim() : null,
    featureImageUrl: raw.featureImageUrl?.trim()
      ? raw.featureImageUrl.trim()
      : null,
    introVideoUrl: raw.introVideoUrl?.trim() ? raw.introVideoUrl.trim() : null,
    tileImageUrls: Array.isArray(raw.tileImageUrls)
      ? raw.tileImageUrls
          .map((u) => (typeof u === "string" ? u.trim() : ""))
          .filter(Boolean)
          .slice(0, LINK_PAGE_THEME_TILE_IMAGES_MAX)
      : [],
  };
}
