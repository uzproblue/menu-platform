/**
 * Registered menu-links theme pack ids.
 * Keep in sync with menu-links `LINK_PAGE_THEME_IDS` and menu-server allowlist.
 */
export const LINK_PAGE_THEME_IDS = ["default", "maxcreme"] as const;

export type LinkPageThemeId = (typeof LINK_PAGE_THEME_IDS)[number];

export const DEFAULT_LINK_PAGE_THEME_ID: LinkPageThemeId = "default";

export const LINK_PAGE_THEME_OPTIONS: ReadonlyArray<{
  id: LinkPageThemeId;
  labelKey: string;
}> = [
  { id: "default", labelKey: "links.themeDefault" },
  { id: "maxcreme", labelKey: "links.themeMaxcreme" },
];

export function isLinkPageThemeId(
  value: string | null | undefined,
): value is LinkPageThemeId {
  if (!value) return false;
  return (LINK_PAGE_THEME_IDS as readonly string[]).includes(value);
}

export function normalizeLinkPageThemeId(
  value: string | null | undefined,
): LinkPageThemeId {
  const trimmed = value?.trim() ?? "";
  return isLinkPageThemeId(trimmed) ? trimmed : DEFAULT_LINK_PAGE_THEME_ID;
}
