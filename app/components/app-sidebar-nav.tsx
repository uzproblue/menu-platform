"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { MenuSectionEntity } from "@/lib/data/global-menu-types";
import { useI18n } from "./i18n-provider";

type NavLinkItem = {
  href: string;
  label: string;
  match: (pathname: string, searchParams: URLSearchParams) => boolean;
};

const topLinks: Array<{
  href: string;
  labelKey: string;
  match: (pathname: string, searchParams: URLSearchParams) => boolean;
}> = [
  { href: "/", labelKey: "nav.home", match: (p) => p === "/" },
  {
    href: "/analytics/acquisition",
    labelKey: "nav.acquisition",
    match: (p) => p.startsWith("/analytics/acquisition"),
  },
  {
    href: "/restaurants",
    labelKey: "nav.restaurants",
    match: (p) => p.startsWith("/restaurants"),
  },
  {
    href: "/links",
    labelKey: "nav.links",
    match: (p) => p.startsWith("/links"),
  },
  {
    href: "/seasonal-menus",
    labelKey: "nav.seasonalMenus",
    match: (p) => p.startsWith("/seasonal-menus"),
  },
  {
    href: "/menu-item-videos",
    labelKey: "nav.menuItemVideos",
    match: (p) => p.startsWith("/menu-item-videos"),
  },
];

const loyaltyChildren: Array<{
  href: string;
  labelKey: string;
  match: (pathname: string, searchParams: URLSearchParams) => boolean;
  ownerOnly?: boolean;
}> = [
  {
    href: "/loyalty/members",
    labelKey: "nav.loyaltyMembers",
    match: (p) => p.startsWith("/loyalty/members"),
  },
  {
    href: "/loyalty/broadcasts",
    labelKey: "nav.loyaltyBroadcasts",
    match: (p) => p.startsWith("/loyalty/broadcasts"),
  },
  {
    href: "/loyalty/segments",
    labelKey: "nav.loyaltySegments",
    match: (p) => p.startsWith("/loyalty/segments"),
  },
  {
    href: "/loyalty/promotions",
    labelKey: "nav.loyaltyPromotions",
    match: (p) => p.startsWith("/loyalty/promotions"),
  },
  {
    href: "/loyalty/operations",
    labelKey: "nav.loyaltyOperations",
    match: (p) => p.startsWith("/loyalty/operations"),
  },
  {
    href: "/loyalty/wallet",
    labelKey: "nav.loyaltyWallet",
    match: (p) =>
      p.startsWith("/loyalty/wallet") && !p.startsWith("/loyalty/wallet/template"),
  },
  {
    href: "/loyalty/wallet/template",
    labelKey: "nav.loyaltyWalletTemplate",
    match: (p) => p.startsWith("/loyalty/wallet/template"),
    ownerOnly: true,
  },
  {
    href: "/loyalty/guest-verification",
    labelKey: "nav.loyaltyGuestVerification",
    match: (p) =>
      p.startsWith("/loyalty/guest-verification") || p.startsWith("/loyalty/telegram"),
  },
];

const reviewsChildren: Array<{
  href: string;
  labelKey: string;
  match: (pathname: string, searchParams: URLSearchParams) => boolean;
}> = [
  {
    href: "/loyalty/reviews",
    labelKey: "nav.loyaltyReviews",
    match: (p) => p.startsWith("/loyalty/reviews"),
  },
  {
    href: "/loyalty/review-requests",
    labelKey: "nav.loyaltyReviewRequests",
    match: (p) => p.startsWith("/loyalty/review-requests"),
  },
];

function isReviewsGroupPath(pathname: string): boolean {
  return (
    pathname.startsWith("/loyalty/reviews") ||
    pathname.startsWith("/loyalty/review-requests")
  );
}

function isLoyaltyGroupPath(pathname: string): boolean {
  return pathname.startsWith("/loyalty") && !isReviewsGroupPath(pathname);
}

function isGlobalMenuGroupPath(pathname: string): boolean {
  if (
    pathname === "/global-menu/sections" ||
    pathname.startsWith("/global-menu/unassigned") ||
    isConstructorsPath(pathname)
  ) {
    return false;
  }
  if (pathname.startsWith("/global-menu/sections/")) return true;
  return (
    pathname.startsWith("/global-menu") &&
    !pathname.startsWith("/global-menu/categories")
  );
}

function isMenuCategoriesGroupPath(pathname: string): boolean {
  return pathname.startsWith("/global-menu/categories");
}

function isSectionsManagePath(pathname: string): boolean {
  return pathname === "/global-menu/sections";
}

function isUnassignedPath(pathname: string): boolean {
  return pathname === "/global-menu/unassigned" || pathname.startsWith("/global-menu/unassigned/");
}

function isConstructorsPath(pathname: string): boolean {
  return (
    pathname === "/global-menu/constructors" ||
    pathname.startsWith("/global-menu/constructors/")
  );
}

type NavGroupId = "globalMenu" | "menuCategories" | "loyalty" | "reviews";

function groupForPath(pathname: string): NavGroupId | null {
  if (isGlobalMenuGroupPath(pathname)) return "globalMenu";
  if (isMenuCategoriesGroupPath(pathname)) return "menuCategories";
  if (isReviewsGroupPath(pathname)) return "reviews";
  if (isLoyaltyGroupPath(pathname)) return "loyalty";
  return null;
}

const settingsItem = {
  href: "/settings",
  labelKey: "nav.settings",
  match: (p: string) => p.startsWith("/settings"),
} as const;

type NavExpandableGroupProps = {
  label: string;
  expanded: boolean;
  onToggle: () => void;
  groupActive: boolean;
  children: NavLinkItem[];
  pathname: string;
  searchParams: URLSearchParams;
  onNavigate?: () => void;
  navItemBaseClass: string;
  childNavItemClass: string;
};

function NavExpandableGroup({
  label,
  expanded,
  onToggle,
  groupActive,
  children,
  pathname,
  searchParams,
  onNavigate,
  navItemBaseClass,
  childNavItemClass,
}: NavExpandableGroupProps) {
  return (
    <div className="flex flex-col gap-0.5">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className={`${navItemBaseClass} flex items-center justify-between gap-2 text-left ${
          groupActive
            ? "bg-foreground/10 text-foreground"
            : "text-foreground/70 hover:bg-foreground/5 hover:text-foreground"
        }`}
      >
        <span>{label}</span>
        <svg
          className={`size-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {expanded ? (
        <div className="flex flex-col gap-0.5 pb-0.5">
          {children.map(({ href, label: childLabel, match }) => {
            const active = match(pathname, searchParams);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => onNavigate?.()}
                className={`${childNavItemClass} ${
                  active
                    ? "bg-foreground/10 text-foreground"
                    : "text-foreground/65 hover:bg-foreground/5 hover:text-foreground"
                }`}
              >
                {childLabel}
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

type AppSidebarNavProps = {
  onNavigate?: () => void;
};

export function AppSidebarNav({ onNavigate }: AppSidebarNavProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const [sections, setSections] = useState<MenuSectionEntity[]>([]);
  const [unassignedCount, setUnassignedCount] = useState<number>(0);
  const [isOwner, setIsOwner] = useState(false);
  // Accordion: only one expandable group is open at a time, so the list stays short
  // on small screens instead of growing past the viewport.
  const [openGroup, setOpenGroup] = useState<NavGroupId | null>(() =>
    groupForPath(pathname),
  );

  useEffect(() => {
    const active = groupForPath(pathname);
    if (active) setOpenGroup(active);
  }, [pathname]);

  const toggleGroup = (id: NavGroupId) =>
    setOpenGroup((current) => (current === id ? null : id));
  const globalMenuExpanded = openGroup === "globalMenu";
  const menuCategoriesExpanded = openGroup === "menuCategories";
  const loyaltyExpanded = openGroup === "loyalty";
  const reviewsExpanded = openGroup === "reviews";

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/settings/restaurant-context", {
          cache: "no-store",
        });
        if (!response.ok) return;
        const payload = (await response.json()) as { isOwner?: boolean };
        if (!cancelled) setIsOwner(Boolean(payload?.isOwner));
      } catch {
        /* non-fatal */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/settings/menu-sections", {
          method: "GET",
          cache: "no-store",
        });
        if (!response.ok) return;
        const payload = (await response.json()) as {
          sections?: MenuSectionEntity[];
        };
        if (cancelled) return;
        const list = Array.isArray(payload.sections) ? payload.sections : [];
        setSections(
          list
            .filter((s) => s.kind === "standard")
            .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
        );
        const unassigned = list.find((s) => s.kind === "unassigned");
        setUnassignedCount(unassigned?.categoriesCount ?? 0);
      } catch {
        /* non-fatal — nav falls back to manage link only */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const globalMenuChildren: NavLinkItem[] = useMemo(() => {
    return sections.map((section) => ({
      href: `/global-menu/sections/${encodeURIComponent(section.id)}`,
      label: section.name,
      match: (p) =>
        p === `/global-menu/sections/${encodeURIComponent(section.id)}` ||
        p === `/global-menu/sections/${section.id}` ||
        (p === "/global-menu" && sections[0]?.id === section.id),
    }));
  }, [sections]);

  const menuCategoriesChildren: NavLinkItem[] = useMemo(() => {
    return sections.map((section) => ({
      href: `/global-menu/categories/section/${encodeURIComponent(section.id)}`,
      label: section.name,
      match: (p, sp) =>
        p === `/global-menu/categories/section/${encodeURIComponent(section.id)}` ||
        p === `/global-menu/categories/section/${section.id}` ||
        (p === "/global-menu/categories" && sections[0]?.id === section.id) ||
        (p === "/global-menu/categories/new" && sp.get("section") === section.id),
    }));
  }, [sections]);

  const settingsActive = settingsItem.match(pathname);
  const globalMenuGroupActive = isGlobalMenuGroupPath(pathname);
  const menuCategoriesGroupActive = isMenuCategoriesGroupPath(pathname);
  const loyaltyGroupActive = isLoyaltyGroupPath(pathname);
  const reviewsGroupActive = isReviewsGroupPath(pathname);
  const sectionsManageActive = isSectionsManagePath(pathname);
  const unassignedActive = isUnassignedPath(pathname);
  const constructorsActive = isConstructorsPath(pathname);
  const navItemBaseClass =
    "block w-full min-h-11 shrink-0 touch-manipulation rounded-xl px-3 py-3 text-sm font-medium leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:min-h-0 sm:py-2.5 [@media(max-height:760px)]:min-h-0 [@media(max-height:760px)]:py-2";
  const childNavItemClass =
    "block w-full min-h-10 shrink-0 touch-manipulation rounded-lg py-2 pl-6 pr-3 text-sm font-medium leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:min-h-0 [@media(max-height:760px)]:min-h-0 [@media(max-height:760px)]:py-1.5";

  const labelForKey = (key: string) => t(key as Parameters<typeof t>[0]);

  const loyaltyNavChildren: NavLinkItem[] = loyaltyChildren
    .filter((item) => !item.ownerOnly || isOwner)
    .map(({ href, labelKey, match }) => ({
      href,
      label: labelForKey(labelKey),
      match,
    }));

  const reviewsNavChildren: NavLinkItem[] = reviewsChildren.map(({ href, labelKey, match }) => ({
    href,
    label: labelForKey(labelKey),
    match,
  }));

  return (
    <nav className="flex min-h-0 flex-1 flex-col p-2" aria-label="Main">
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain [&>*]:shrink-0">
        <Link
          href="/"
          onClick={() => onNavigate?.()}
          className={`${navItemBaseClass} ${
            pathname === "/"
              ? "bg-foreground/10 text-foreground"
              : "text-foreground/70 hover:bg-foreground/5 hover:text-foreground"
          }`}
        >
          {labelForKey("nav.home")}
        </Link>

        <NavExpandableGroup
          label={labelForKey("nav.globalMenu")}
          expanded={globalMenuExpanded}
          onToggle={() => toggleGroup("globalMenu")}
          groupActive={globalMenuGroupActive}
          children={globalMenuChildren}
          pathname={pathname}
          searchParams={searchParams}
          onNavigate={onNavigate}
          navItemBaseClass={navItemBaseClass}
          childNavItemClass={childNavItemClass}
        />

        <NavExpandableGroup
          label={labelForKey("nav.menuCategories")}
          expanded={menuCategoriesExpanded}
          onToggle={() => toggleGroup("menuCategories")}
          groupActive={menuCategoriesGroupActive}
          children={menuCategoriesChildren}
          pathname={pathname}
          searchParams={searchParams}
          onNavigate={onNavigate}
          navItemBaseClass={navItemBaseClass}
          childNavItemClass={childNavItemClass}
        />

        <Link
          href="/global-menu/sections"
          onClick={() => onNavigate?.()}
          className={`${navItemBaseClass} ${
            sectionsManageActive
              ? "bg-foreground/10 text-foreground"
              : "text-foreground/70 hover:bg-foreground/5 hover:text-foreground"
          }`}
        >
          {labelForKey("nav.sections")}
        </Link>

        <Link
          href="/global-menu/unassigned"
          onClick={() => onNavigate?.()}
          className={`${navItemBaseClass} flex items-center justify-between gap-2 ${
            unassignedActive
              ? "bg-foreground/10 text-foreground"
              : "text-foreground/70 hover:bg-foreground/5 hover:text-foreground"
          }`}
        >
          <span>{labelForKey("nav.unassigned")}</span>
          {unassignedCount > 0 ? (
            <span className="inline-flex size-5 items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              {unassignedCount}
            </span>
          ) : null}
        </Link>

        <Link
          href="/global-menu/constructors"
          onClick={() => onNavigate?.()}
          className={`${navItemBaseClass} ${
            constructorsActive
              ? "bg-foreground/10 text-foreground"
              : "text-foreground/70 hover:bg-foreground/5 hover:text-foreground"
          }`}
        >
          {labelForKey("nav.constructors")}
        </Link>

        {topLinks.slice(1).map(({ href, labelKey, match }) => {
          const active = match(pathname, searchParams);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => onNavigate?.()}
              className={`${navItemBaseClass} ${
                active
                  ? "bg-foreground/10 text-foreground"
                  : "text-foreground/70 hover:bg-foreground/5 hover:text-foreground"
              }`}
            >
              {labelForKey(labelKey)}
            </Link>
          );
        })}

        <NavExpandableGroup
          label={labelForKey("nav.loyalty")}
          expanded={loyaltyExpanded}
          onToggle={() => toggleGroup("loyalty")}
          groupActive={loyaltyGroupActive}
          children={loyaltyNavChildren}
          pathname={pathname}
          searchParams={searchParams}
          onNavigate={onNavigate}
          navItemBaseClass={navItemBaseClass}
          childNavItemClass={childNavItemClass}
        />

        <NavExpandableGroup
          label={labelForKey("nav.reviewsGroup")}
          expanded={reviewsExpanded}
          onToggle={() => toggleGroup("reviews")}
          groupActive={reviewsGroupActive}
          children={reviewsNavChildren}
          pathname={pathname}
          searchParams={searchParams}
          onNavigate={onNavigate}
          navItemBaseClass={navItemBaseClass}
          childNavItemClass={childNavItemClass}
        />
      </div>
      <div className="mt-2 shrink-0 border-t border-foreground/10 pt-2">
        <Link
          href={settingsItem.href}
          onClick={() => onNavigate?.()}
          className={`${navItemBaseClass} ${
            settingsActive
              ? "bg-foreground/10 text-foreground"
              : "text-foreground/70 hover:bg-foreground/5 hover:text-foreground"
          }`}
        >
          {labelForKey(settingsItem.labelKey)}
        </Link>
      </div>
    </nav>
  );
}
