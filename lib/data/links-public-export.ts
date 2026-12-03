import {
  LINK_PAGE_SOCIAL_KEYS,
  type LinkPageContact,
  type LinkPageSocialKey,
} from "@/lib/link-page-contact";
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
  links: Array<{
    id: string;
    title: string;
    url: string;
    enabled?: boolean;
    translations?: LinksPublicExportLinkTranslation[];
  }>;
};

/** Strip empty values; drop reservation unless enabled with a phone number. */
export function buildLinksPublicContact(
  contact: LinkPageContact | null | undefined,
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
  return Object.keys(out).length > 0 ? out : undefined;
}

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
    contact: buildLinksPublicContact(source.contact),
  };
}
