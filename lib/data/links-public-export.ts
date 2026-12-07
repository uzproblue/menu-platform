import {
  LINK_PAGE_OFFER_IMAGES_MAX,
  LINK_PAGE_SOCIAL_KEYS,
  type LinkPageContact,
  type LinkPageSocialKey,
} from "@/lib/link-page-contact";
import {
  emptyLinkPageThemeMedia,
  type LinkPageThemeMedia,
} from "@/lib/link-page-theme-media";
import { expandR2AssetToPublicUrl } from "@/lib/r2-object-key";

export const LINKS_PUBLIC_EXPORT_SCHEMA_VERSION = 3 as const;

export type LinksPublicHoursDay = {
  closed: boolean;
  open: string;
  close: string;
};

export type LinksPublicSeatingOption = {
  id: string;
  title: string;
  translations: LinksPublicExportLinkTranslation[];
};

export type LinksPublicContact = {
  address?: string;
  mapUrl?: string;
  phone?: string;
  /** 7 entries, Monday first. */
  hours?: LinksPublicHoursDay[];
  socials?: Partial<Record<LinkPageSocialKey, string>>;
  /** Present only when reservations are enabled and a WhatsApp number is set. */
  reservation?: {
    whatsappPhone: string;
    messageLang: string;
    seatingOptions: LinksPublicSeatingOption[];
  };
  /** Menu-customer review page URL; present only when staff configured one. */
  review?: { url: string };
  /** Present only when the fee is enabled and the percent is greater than 0. */
  serviceFee?: { percent: number };
  /** Present only when offers are enabled, have an item, and a WhatsApp number is set. */
  offers?: LinksPublicOffers;
};

export type LinksPublicOffer = {
  id: string;
  title: string;
  description: string;
  details: string;
  /** Public image URLs. */
  images: string[];
  message: string;
  translations: { lang: string; title: string; description: string; details: string }[];
};

export type LinksPublicOffers = {
  /** Digits only; the reservation WhatsApp number. */
  whatsappPhone: string;
  messageLang: string;
  banner: {
    title: string;
    subtitle: string;
    accentColor: string;
    imageUrl: string;
    translations: { lang: string; title: string; subtitle: string }[];
  };
  items: LinksPublicOffer[];
};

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
/** Absolute public URLs for theme-pack media (optional; packs fall back to stock). */
export type LinksPublicThemeMedia = {
  heroImageUrl?: string;
  featureImageUrl?: string;
  introVideoUrl?: string;
  tileImageUrls?: string[];
};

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
  contact?: LinksPublicContact;
  themeMedia?: LinksPublicThemeMedia;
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
  contact?: LinkPageContact | null;
  themeMedia?: LinkPageThemeMedia | null;
  links: Array<{
    id: string;
    title: string;
    url: string;
    enabled?: boolean;
    translations?: LinksPublicExportLinkTranslation[];
  }>;
};

function expandMediaUrl(
  raw: string | null | undefined,
  publicBaseUrl: string,
): string | undefined {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return undefined;
  return expandR2AssetToPublicUrl(trimmed, publicBaseUrl) ?? trimmed;
}

/** Expand R2 keys; omit empty theme media entirely. */
export function buildLinksPublicThemeMedia(
  themeMedia: LinkPageThemeMedia | null | undefined,
  publicBaseUrl: string,
): LinksPublicThemeMedia | undefined {
  const src = themeMedia ?? emptyLinkPageThemeMedia();
  const out: LinksPublicThemeMedia = {};
  const hero = expandMediaUrl(src.heroImageUrl, publicBaseUrl);
  if (hero) out.heroImageUrl = hero;
  const feature = expandMediaUrl(src.featureImageUrl, publicBaseUrl);
  if (feature) out.featureImageUrl = feature;
  const intro = expandMediaUrl(src.introVideoUrl, publicBaseUrl);
  if (intro) out.introVideoUrl = intro;
  const tiles = (src.tileImageUrls ?? [])
    .map((u) => expandMediaUrl(u, publicBaseUrl))
    .filter((u): u is string => Boolean(u));
  if (tiles.length > 0) out.tileImageUrls = tiles;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Offers go public only when enabled, at least one offer has a title, and the
 * reservation WhatsApp number is valid (the reservation itself may be off).
 */
function buildLinksPublicOffers(
  contact: LinkPageContact,
  phoneDigits: string,
  publicBaseUrl?: string,
): LinksPublicOffers | undefined {
  const src = contact.offers;
  if (!src?.enabled || phoneDigits.length < 8) return undefined;
  const items = (src.items ?? [])
    .filter((i) => i.title?.trim())
    .map((i) => ({
      id: i.id,
      title: i.title.trim(),
      description: (i.description ?? "").trim(),
      details: (i.details ?? "").trim(),
      images: (i.images ?? [])
        .map((raw) => raw?.trim() ?? "")
        .filter(Boolean)
        .slice(0, LINK_PAGE_OFFER_IMAGES_MAX)
        .map((raw) =>
          publicBaseUrl ? (expandR2AssetToPublicUrl(raw, publicBaseUrl) ?? raw) : raw,
        ),
      message: (i.message ?? "").trim(),
      translations: (i.translations ?? [])
        .filter((t) => t.lang?.trim() && t.title?.trim())
        .map((t) => ({
          lang: t.lang.trim().toUpperCase(),
          title: t.title.trim(),
          description: (t.description ?? "").trim(),
          details: (t.details ?? "").trim(),
        })),
    }));
  if (items.length === 0) return undefined;

  const b = src.banner;
  const imageRaw = b?.imageUrl?.trim() ?? "";
  const imageUrl =
    imageRaw && publicBaseUrl
      ? (expandR2AssetToPublicUrl(imageRaw, publicBaseUrl) ?? imageRaw)
      : imageRaw;
  return {
    whatsappPhone: phoneDigits,
    messageLang: contact.reservation?.messageLang?.trim().toUpperCase() ?? "",
    banner: {
      title: b?.title?.trim() ?? "",
      subtitle: b?.subtitle?.trim() ?? "",
      accentColor: /^#[0-9a-fA-F]{6}$/.test(b?.accentColor ?? "") ? b!.accentColor : "",
      imageUrl,
      translations: (b?.translations ?? [])
        .filter((t) => t.lang?.trim() && (t.title?.trim() || t.subtitle?.trim()))
        .map((t) => ({
          lang: t.lang.trim().toUpperCase(),
          title: (t.title ?? "").trim(),
          subtitle: (t.subtitle ?? "").trim(),
        })),
    },
    items,
  };
}

/** Strip empty values; drop reservation unless enabled with a phone number. */
export function buildLinksPublicContact(
  contact: LinkPageContact | null | undefined,
  publicBaseUrl?: string,
): LinksPublicContact | undefined {
  if (!contact) return undefined;
  const out: LinksPublicContact = {};
  if (contact.address?.trim()) out.address = contact.address.trim();
  if (contact.mapUrl?.trim()) out.mapUrl = contact.mapUrl.trim();
  if (contact.phone?.trim()) out.phone = contact.phone.trim();
  if (Array.isArray(contact.hours) && contact.hours.length === 7) {
    out.hours = contact.hours.map((d) =>
      d.closed
        ? { closed: true, open: "", close: "" }
        : { closed: false, open: d.open, close: d.close },
    );
  }
  const socials: Partial<Record<LinkPageSocialKey, string>> = {};
  for (const key of LINK_PAGE_SOCIAL_KEYS) {
    const url = contact.socials?.[key]?.trim();
    if (url) socials[key] = url;
  }
  if (Object.keys(socials).length > 0) out.socials = socials;

  const r = contact.reservation;
  const phone = r?.whatsappPhone?.replace(/\D/g, "") ?? "";
  if (r?.enabled && phone.length >= 8) {
    out.reservation = {
      whatsappPhone: phone,
      messageLang: r.messageLang?.trim().toUpperCase() ?? "",
      seatingOptions: (r.seatingOptions ?? [])
        .filter((s) => s.title?.trim())
        .map((s) => ({
          id: s.id,
          title: s.title.trim(),
          translations: (s.translations ?? [])
            .filter((t) => t.lang?.trim() && t.title?.trim())
            .map((t) => ({
              lang: t.lang.trim().toUpperCase(),
              title: t.title.trim(),
            })),
        })),
    };
  }
  const reviewUrl = contact.review?.url?.trim();
  if (reviewUrl) out.review = { url: reviewUrl };

  const fee = contact.serviceFee;
  if (
    fee?.enabled &&
    typeof fee.percent === "number" &&
    Number.isFinite(fee.percent) &&
    fee.percent > 0
  ) {
    const percent = Math.round(Math.min(100, fee.percent) * 100) / 100;
    if (percent > 0) out.serviceFee = { percent };
  }

  const offers = buildLinksPublicOffers(contact, phone, publicBaseUrl);
  if (offers) out.offers = offers;
  return Object.keys(out).length > 0 ? out : undefined;
}

export function buildLinksPublicExport(
  source: LinksPublicExportSource,
  publicBaseUrl: string,
): LinksPublicExport {
  const avatarExpanded =
    expandR2AssetToPublicUrl(source.avatarUrl, publicBaseUrl) ??
    source.avatarUrl;

  const themeMedia = buildLinksPublicThemeMedia(source.themeMedia, publicBaseUrl);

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
    contact: buildLinksPublicContact(source.contact, publicBaseUrl),
    ...(themeMedia ? { themeMedia } : {}),
  };
}
