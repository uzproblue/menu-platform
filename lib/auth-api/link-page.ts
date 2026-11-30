import { authApiJson } from "./client";

export type LinkPageLink = {
  id: string;
  title: string;
  url: string;
  enabled: boolean;
};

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
  updatedAt: string | null;
  options: LinkPageThemeOption[];
};

export type RestaurantLinkPageInput = {
  enabled: boolean;
  title: string;
  bio: string;
  avatarUrl: string | null;
  themeId: string;
  customDomain: string | null;
  links: LinkPageLink[];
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
