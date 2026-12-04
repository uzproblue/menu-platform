/** Shared (client + server safe) types for the links-page contact / reservation block. */

export const LINK_PAGE_SOCIAL_KEYS = [
  "instagram",
  "tiktok",
  "telegram",
  "whatsapp",
  "facebook",
  "youtube",
  "website",
] as const;
export type LinkPageSocialKey = (typeof LINK_PAGE_SOCIAL_KEYS)[number];

export type LinkPageHoursDay = {
  closed: boolean;
  open: string;
  close: string;
};

export type LinkPageSeatingOption = {
  id: string;
  title: string;
  translations?: { lang: string; title: string }[];
};

export type LinkPageReservation = {
  enabled: boolean;
  whatsappPhone: string;
  messageLang: string;
  seatingOptions: LinkPageSeatingOption[];
};

export type LinkPageContact = {
  address: string;
  mapUrl: string;
  phone: string;
  /** Empty = hours hidden; otherwise 7 entries Mon..Sun. */
  hours: LinkPageHoursDay[];
  socials: Record<LinkPageSocialKey, string>;
  reservation: LinkPageReservation;
  /** Menu-customer review page URL (`.../{locationId}/review`). Empty = no button. */
  review: { url: string };
  /** Shown on the public links page when enabled and percent is greater than 0. */
  serviceFee: LinkPageServiceFee;
  /** Offers banner + sheet; each offer opens a WhatsApp chat with prefilled text. */
  offers: LinkPageOffers;
};

export const LINK_PAGE_OFFERS_MAX = 10;
export const LINK_PAGE_OFFER_TITLE_MAX = 60;
export const LINK_PAGE_OFFER_DESCRIPTION_MAX = 160;
export const LINK_PAGE_OFFER_MESSAGE_MAX = 500;
export const LINK_PAGE_OFFER_DETAILS_MAX = 1200;
export const LINK_PAGE_OFFER_IMAGES_MAX = 4;
export const LINK_PAGE_OFFERS_BANNER_TITLE_MAX = 60;
export const LINK_PAGE_OFFERS_BANNER_SUBTITLE_MAX = 100;

export type LinkPageOfferTranslation = {
  lang: string;
  title: string;
  description: string;
  details: string;
};

export type LinkPageOffer = {
  id: string;
  title: string;
  /** Short line shown in the offers list. */
  description: string;
  /** Full text shown in the offer drawer (line breaks kept). */
  details: string;
  /** R2 object keys / asset URLs, up to LINK_PAGE_OFFER_IMAGES_MAX. */
  images: string[];
  /** Prefilled WhatsApp text. Empty = generated from the title. */
  message: string;
  translations: LinkPageOfferTranslation[];
};

export type LinkPageOffersBannerTranslation = {
  lang: string;
  title: string;
  subtitle: string;
};

export type LinkPageOffersBanner = {
  title: string;
  subtitle: string;
  /** `#rrggbb` or empty. */
  accentColor: string;
  /** R2 object key / asset URL, or empty. */
  imageUrl: string;
  translations: LinkPageOffersBannerTranslation[];
};

export type LinkPageOffers = {
  enabled: boolean;
  banner: LinkPageOffersBanner;
  items: LinkPageOffer[];
};

export function emptyLinkPageOffers(): LinkPageOffers {
  return {
    enabled: false,
    banner: { title: "", subtitle: "", accentColor: "", imageUrl: "", translations: [] },
    items: [],
  };
}

export type LinkPageServiceFee = {
  enabled: boolean;
  /** 0–100, at most two decimal places. */
  percent: number;
};

export function emptyLinkPageContact(): LinkPageContact {
  return {
    address: "",
    mapUrl: "",
    phone: "",
    hours: [],
    socials: {
      instagram: "",
      tiktok: "",
      telegram: "",
      whatsapp: "",
      facebook: "",
      youtube: "",
      website: "",
    },
    reservation: {
      enabled: false,
      whatsappPhone: "",
      messageLang: "",
      seatingOptions: [],
    },
    review: { url: "" },
    serviceFee: { enabled: false, percent: 0 },
    offers: emptyLinkPageOffers(),
  };
}

export function defaultHoursWeek(): LinkPageHoursDay[] {
  return Array.from({ length: 7 }, () => ({
    closed: false,
    open: "10:00",
    close: "23:00",
  }));
}
