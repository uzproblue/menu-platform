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
};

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
  };
}

export function defaultHoursWeek(): LinkPageHoursDay[] {
  return Array.from({ length: 7 }, () => ({
    closed: false,
    open: "10:00",
    close: "23:00",
  }));
}
