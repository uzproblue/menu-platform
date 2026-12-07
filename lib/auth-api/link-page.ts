import { authApiJson } from "./client";

export type LinkPageTitleTranslation = {
  lang: string;
  title: string;
};

export type LinkPageTranslation = {
  lang: string;
  title: string;
  bio: string;
};

export type LinkPageLink = {
  id: string;
  title: string;
  url: string;
  enabled: boolean;
  translations?: LinkPageTitleTranslation[];
};

import type { LinkPageContact } from "../link-page-contact";
export * from "../link-page-contact";
import type { LinkPageThemeMedia } from "../link-page-theme-media";
export * from "../link-page-theme-media";

export type LinkPageThemeOption = {
  id: string;
  label: string;
};

export type RestaurantLinkPageResponse = {
  restaurantId: string;
  slug: string;
  enabled: boolean;
  title: string;
  bio: string;
  avatarUrl: string | null;
  themeId: string;
  customDomain: string | null;
  links: LinkPageLink[];
  translations: LinkPageTranslation[];
  contact: LinkPageContact;
  themeMedia?: LinkPageThemeMedia;
  translationLangs: string[];
  updatedAt: string | null;
  options: LinkPageThemeOption[];
  translationSync?: { synced: boolean };
};

export type RestaurantLinkPageInput = {
  enabled: boolean;
  title: string;
  bio: string;
  avatarUrl: string | null;
  themeId: string;
  customDomain: string | null;
  links: LinkPageLink[];
  translations?: LinkPageTranslation[];
  contact?: LinkPageContact;
  themeMedia?: LinkPageThemeMedia;
};

export async function getRestaurantLinkPageWithAuthServer(
  accessToken: string,
  restaurantId: string,
) {
  return authApiJson<RestaurantLinkPageResponse>({
    path: `/api/restaurants/${encodeURIComponent(restaurantId)}/link-page`,
    method: "GET",
    accessToken,
    restaurantId,
  });
}

export async function putRestaurantLinkPageWithAuthServer(
  accessToken: string,
  restaurantId: string,
  body: RestaurantLinkPageInput,
) {
  return authApiJson<RestaurantLinkPageResponse>({
    path: `/api/restaurants/${encodeURIComponent(restaurantId)}/link-page`,
    method: "PUT",
    accessToken,
    restaurantId,
    body,
  });
}
