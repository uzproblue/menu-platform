"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/app/components/i18n-provider";
import {
  LINK_PAGE_THEME_OPTIONS,
  normalizeLinkPageThemeId,
  type LinkPageThemeId,
} from "@/lib/link-page-theme";
import {
  defaultHoursWeek,
  emptyLinkPageContact,
  emptyLinkPageOffers,
  LINK_PAGE_OFFER_DESCRIPTION_MAX,
  LINK_PAGE_OFFER_DETAILS_MAX,
  LINK_PAGE_OFFER_IMAGES_MAX,
  LINK_PAGE_OFFER_MESSAGE_MAX,
  LINK_PAGE_OFFER_TITLE_MAX,
  LINK_PAGE_OFFERS_BANNER_SUBTITLE_MAX,
  LINK_PAGE_OFFERS_BANNER_TITLE_MAX,
  LINK_PAGE_OFFERS_MAX,
  LINK_PAGE_SOCIAL_KEYS,
  type LinkPageContact,
  type LinkPageOffer,
  type LinkPageOffers,
  type LinkPageSocialKey,
} from "@/lib/link-page-contact";
import {
  emptyLinkPageThemeMedia,
  LINK_PAGE_THEME_TILE_IMAGES_MAX,
  normalizeLinkPageThemeMedia,
  type LinkPageThemeMedia,
} from "@/lib/link-page-theme-media";
import { expandR2AssetToPublicUrl } from "@/lib/r2-object-key";
import { uploadFileToR2 } from "@/lib/r2-upload-client";

type LinkDraft = {
  id: string;
  title: string;
  url: string;
  enabled: boolean;
};

type LinkPageResponse = {
  restaurantId?: string;
  slug?: string;
  enabled?: boolean;
  title?: string;
  bio?: string;
  avatarUrl?: string | null;
  themeId?: string;
  customDomain?: string | null;
  links?: LinkDraft[];
  contact?: Partial<LinkPageContact>;
  themeMedia?: Partial<LinkPageThemeMedia>;
  translationLangs?: string[];
  publicUrl?: string | null;
  message?: string;
  error?: string;
  export?: {
    ok: boolean;
    message?: string;
    publicUrl?: string;
    domainSync?: { ok: boolean; message?: string };
  };
};

function newLinkId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `link-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const SOCIAL_LABELS: Record<LinkPageSocialKey, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  youtube: "YouTube",
  website: "Website",
};

const DAY_KEYS = [
  "links.day0",
  "links.day1",
  "links.day2",
  "links.day3",
  "links.day4",
  "links.day5",
  "links.day6",
] as const;

const INPUT_CLASS =
  "w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm outline-none focus:border-foreground/40";

function serviceFeePercentFromRaw(value: unknown): number {
  const source = typeof value === "string" ? value.trim().replace(",", ".") : value;
  const n = Number(source);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n * 100) / 100));
}

function normalizeOffers(raw: Partial<LinkPageOffers> | undefined): LinkPageOffers {
  const base = emptyLinkPageOffers();
  return {
    enabled: raw?.enabled === true,
    banner: { ...base.banner, ...(raw?.banner ?? {}) },
    items: Array.isArray(raw?.items)
      ? raw.items.map((item) => ({
          ...item,
          details: item.details ?? "",
          images: Array.isArray(item.images) ? item.images : [],
          translations: (item.translations ?? []).map((t) => ({
            ...t,
            details: t.details ?? "",
          })),
        }))
      : [],
  };
}

const OFFER_COLOR_PRESETS = ["#009246", "#ce2b37", "#d97706", "#2563eb", "#7c3aed", "#111827"];

function normalizeContact(
  raw: Partial<LinkPageContact> | undefined,
  langs: string[],
): LinkPageContact {
  const base = emptyLinkPageContact();
  const c: LinkPageContact = {
    ...base,
    ...raw,
    socials: { ...base.socials, ...(raw?.socials ?? {}) },
    reservation: { ...base.reservation, ...(raw?.reservation ?? {}) },
    review: { ...base.review, ...(raw?.review ?? {}) },
    serviceFee: {
      ...base.serviceFee,
      ...(raw?.serviceFee ?? {}),
      enabled: raw?.serviceFee?.enabled === true,
      percent: serviceFeePercentFromRaw(raw?.serviceFee?.percent),
    },
    hours: Array.isArray(raw?.hours) && raw.hours.length === 7 ? raw.hours : [],
    offers: normalizeOffers(raw?.offers),
  };
  if (!c.reservation.messageLang) {
    c.reservation.messageLang = langs.includes("RU") ? "RU" : (langs[0] ?? "");
  }
  return c;
}

function publicAssetUrl(key: string | null | undefined): string | null {
  if (!key?.trim()) return null;
  const base =
    process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") ||
    "";
  return expandR2AssetToPublicUrl(key, base) ?? key;
}

export function LinksPageClient() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const [slug, setSlug] = useState("");
  const [publicUrl, setPublicUrl] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [title, setTitle] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [themeId, setThemeId] = useState<LinkPageThemeId>("default");
  const [customDomain, setCustomDomain] = useState("");
  const [previousCustomDomain, setPreviousCustomDomain] = useState<string | null>(
    null,
  );
  const [links, setLinks] = useState<LinkDraft[]>([]);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [themeMediaUploading, setThemeMediaUploading] = useState<string | null>(null);
  const [offerImageUploading, setOfferImageUploading] = useState(false);
  const [offerGalleryUploading, setOfferGalleryUploading] = useState<string | null>(null);
  const [contact, setContact] = useState<LinkPageContact>(emptyLinkPageContact());
  const [themeMedia, setThemeMedia] = useState<LinkPageThemeMedia>(emptyLinkPageThemeMedia());
  const [serviceFeePercentText, setServiceFeePercentText] = useState("0");
  const serviceFeePercentTextRef = useRef(serviceFeePercentText);
  function updateServiceFeePercentText(next: string) {
    serviceFeePercentTextRef.current = next;
    setServiceFeePercentText(next);
  }
  const [translationLangs, setTranslationLangs] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/link-page", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as LinkPageResponse | null;
      if (!res.ok) {
        setError(
          data?.message || data?.error || t("links.loadError"),
        );
        return;
      }
      setSlug(data?.slug ?? "");
      setPublicUrl(data?.publicUrl ?? null);
      setEnabled(Boolean(data?.enabled));
      setTitle(data?.title ?? "");
      setBio(data?.bio ?? "");
      setAvatarUrl(data?.avatarUrl ?? null);
      setThemeId(normalizeLinkPageThemeId(data?.themeId));
      setCustomDomain(data?.customDomain ?? "");
      setPreviousCustomDomain(data?.customDomain ?? null);
      setLinks(
        Array.isArray(data?.links)
          ? data!.links!.map((l) => ({
              id: l.id || newLinkId(),
              title: l.title ?? "",
              url: l.url ?? "",
              enabled: l.enabled !== false,
            }))
          : [],
      );
      const langs = Array.isArray(data?.translationLangs)
        ? data!.translationLangs!
        : [];
      setTranslationLangs(langs);
      const nextContact = normalizeContact(data?.contact, langs);
      setContact(nextContact);
      setThemeMedia(normalizeLinkPageThemeMedia(data?.themeMedia));
      updateServiceFeePercentText(String(nextContact.serviceFee.percent));
    } catch {
      setError(t("links.loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onAvatarChange(file: File | null) {
    if (!file) return;
    setAvatarUploading(true);
    setError(null);
    try {
      const key = await uploadFileToR2(file, "location-logo");
      setAvatarUrl(key);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("links.avatarUploadError"));
    } finally {
      setAvatarUploading(false);
    }
  }

  async function uploadThemeMediaSlot(
    slot: "heroImageUrl" | "featureImageUrl" | `tile-${number}`,
    file: File | null,
  ) {
    if (!file) return;
    setThemeMediaUploading(slot);
    setError(null);
    try {
      const key = await uploadFileToR2(file, "link-page-media");
      setThemeMedia((prev) => {
        if (slot === "heroImageUrl" || slot === "featureImageUrl") {
          return { ...prev, [slot]: key };
        }
        const index = Number(slot.slice("tile-".length));
        const tiles = Array.from(
          { length: LINK_PAGE_THEME_TILE_IMAGES_MAX },
          (_, i) => prev.tileImageUrls[i] ?? "",
        );
        tiles[index] = key;
        return { ...prev, tileImageUrls: tiles };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("links.themeMediaUploadError"));
    } finally {
      setThemeMediaUploading(null);
    }
  }

  function clearThemeMediaSlot(
    slot: "heroImageUrl" | "featureImageUrl" | `tile-${number}`,
  ) {
    setThemeMedia((prev) => {
      if (slot === "heroImageUrl" || slot === "featureImageUrl") {
        return { ...prev, [slot]: null };
      }
      const index = Number(slot.slice("tile-".length));
      const tiles = Array.from(
        { length: LINK_PAGE_THEME_TILE_IMAGES_MAX },
        (_, i) => prev.tileImageUrls[i] ?? "",
      );
      tiles[index] = "";
      return { ...prev, tileImageUrls: tiles };
    });
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setSaved(null);
    const serviceFee = {
      enabled: contact.serviceFee.enabled,
      percent: serviceFeePercentFromRaw(serviceFeePercentTextRef.current),
    };
    updateServiceFeePercentText(String(serviceFee.percent));
    try {
      const res = await fetch("/api/settings/link-page", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          title,
          bio,
          avatarUrl,
          themeId,
          customDomain: customDomain.trim() || null,
          previousCustomDomain,
          links,
          themeMedia: {
            ...themeMedia,
            tileImageUrls: themeMedia.tileImageUrls
              .map((u) => u.trim())
              .filter(Boolean)
              .slice(0, LINK_PAGE_THEME_TILE_IMAGES_MAX),
          },
          contact: {
            ...contact,
            serviceFee,
            reservation: {
              ...contact.reservation,
              seatingOptions: contact.reservation.seatingOptions.filter((s) =>
                s.title.trim(),
              ),
            },
            offers: {
              ...contact.offers,
              items: contact.offers.items.filter((i) => i.title.trim()),
            },
          },
        }),
      });
      const data = (await res.json().catch(() => null)) as LinkPageResponse | null;
      if (!res.ok) {
        setError(data?.message || data?.error || t("links.saveError"));
        return;
      }
      setPreviousCustomDomain(data?.customDomain ?? null);
      setCustomDomain(data?.customDomain ?? "");
      setPublicUrl(data?.publicUrl ?? null);
      setSlug(data?.slug ?? slug);
      if (data?.export && !data.export.ok) {
        setSaved(t("links.savedExportWarn"));
      } else {
        setSaved(t("links.saved"));
      }
      if (data?.contact) {
        const nextContact = normalizeContact(data.contact, translationLangs);
        if (!data.contact.serviceFee) nextContact.serviceFee = serviceFee;
        setContact(nextContact);
        updateServiceFeePercentText(String(nextContact.serviceFee.percent));
      }
      if (data?.themeMedia) {
        setThemeMedia(normalizeLinkPageThemeMedia(data.themeMedia));
      }
    } catch {
      setError(t("links.saveError"));
    } finally {
      setPending(false);
    }
  }

  function updateLink(id: string, patch: Partial<LinkDraft>) {
    setLinks((prev) =>
      prev.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    );
  }

  function moveLink(id: string, dir: -1 | 1) {
    setLinks((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      if (idx < 0) return prev;
      const next = idx + dir;
      if (next < 0 || next >= prev.length) return prev;
      const copy = [...prev];
      const tmp = copy[idx]!;
      copy[idx] = copy[next]!;
      copy[next] = tmp;
      return copy;
    });
  }

  function patchContact(patch: Partial<LinkPageContact>) {
    setContact((prev) => ({ ...prev, ...patch }));
  }

  function patchReservation(patch: Partial<LinkPageContact["reservation"]>) {
    setContact((prev) => ({
      ...prev,
      reservation: { ...prev.reservation, ...patch },
    }));
  }

  function patchServiceFee(patch: Partial<LinkPageContact["serviceFee"]>) {
    setContact((prev) => ({
      ...prev,
      serviceFee: { ...prev.serviceFee, ...patch },
    }));
  }

  function updateHours(
    index: number,
    patch: Partial<LinkPageContact["hours"][number]>,
  ) {
    setContact((prev) => ({
      ...prev,
      hours: prev.hours.map((d, i) => (i === index ? { ...d, ...patch } : d)),
    }));
  }

  function updateSeat(id: string, title: string) {
    setContact((prev) => ({
      ...prev,
      reservation: {
        ...prev.reservation,
        seatingOptions: prev.reservation.seatingOptions.map((s) =>
          s.id === id ? { ...s, title } : s,
        ),
      },
    }));
  }

  function patchOffers(patch: Partial<LinkPageOffers>) {
    setContact((prev) => ({ ...prev, offers: { ...prev.offers, ...patch } }));
  }

  function patchOfferBanner(patch: Partial<LinkPageOffers["banner"]>) {
    setContact((prev) => ({
      ...prev,
      offers: { ...prev.offers, banner: { ...prev.offers.banner, ...patch } },
    }));
  }

  function updateOffer(id: string, patch: Partial<LinkPageOffer>) {
    setContact((prev) => ({
      ...prev,
      offers: {
        ...prev.offers,
        items: prev.offers.items.map((o) => (o.id === id ? { ...o, ...patch } : o)),
      },
    }));
  }

  function moveOffer(id: string, dir: -1 | 1) {
    setContact((prev) => {
      const list = [...prev.offers.items];
      const idx = list.findIndex((o) => o.id === id);
      const next = idx + dir;
      if (idx < 0 || next < 0 || next >= list.length) return prev;
      [list[idx], list[next]] = [list[next]!, list[idx]!];
      return { ...prev, offers: { ...prev.offers, items: list } };
    });
  }

  async function onOfferGalleryImageChange(offerId: string, file: File | null) {
    if (!file) return;
    setOfferGalleryUploading(offerId);
    setError(null);
    try {
      const key = await uploadFileToR2(file, "location-logo");
      setContact((prev) => ({
        ...prev,
        offers: {
          ...prev.offers,
          items: prev.offers.items.map((o) =>
            o.id === offerId && o.images.length < LINK_PAGE_OFFER_IMAGES_MAX
              ? { ...o, images: [...o.images, key] }
              : o,
          ),
        },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("links.avatarUploadError"));
    } finally {
      setOfferGalleryUploading(null);
    }
  }

  async function onOfferImageChange(file: File | null) {
    if (!file) return;
    setOfferImageUploading(true);
    setError(null);
    try {
      const key = await uploadFileToR2(file, "location-logo");
      patchOfferBanner({ imageUrl: key });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("links.avatarUploadError"));
    } finally {
      setOfferImageUploading(false);
    }
  }

  function moveSeat(id: string, dir: -1 | 1) {
    setContact((prev) => {
      const list = [...prev.reservation.seatingOptions];
      const idx = list.findIndex((s) => s.id === id);
      const next = idx + dir;
      if (idx < 0 || next < 0 || next >= list.length) return prev;
      [list[idx], list[next]] = [list[next]!, list[idx]!];
      return {
        ...prev,
        reservation: { ...prev.reservation, seatingOptions: list },
      };
    });
  }

  const avatarPreview = publicAssetUrl(avatarUrl);

  if (loading) {
    return (
      <div className="rounded-2xl border border-foreground/10 bg-background/60 p-6 text-sm text-foreground/60">
        {t("links.loading")}
      </div>
    );
  }

  return (
    <form onSubmit={onSave} className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("links.title")}
        </h1>
        <p className="text-sm text-foreground/60">{t("links.subtitle")}</p>
      </header>

      {error ? (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300">
          {saved}
        </p>
      ) : null}

      <section className="space-y-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-foreground">
            {t("links.enabled")}
          </span>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="size-4 accent-foreground"
          />
        </label>

        {publicUrl ? (
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-foreground/50">
              {t("links.publicUrl")}
            </p>
            <a
              href={publicUrl}
              target="_blank"
              rel="noreferrer"
              className="break-all text-sm font-medium text-foreground underline-offset-2 hover:underline"
            >
              {publicUrl}
            </a>
            {slug ? (
              <p className="text-xs text-foreground/50">
                {t("links.slugLabel")}: {slug}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-foreground/50">{t("links.publicUrlMissing")}</p>
        )}

        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground" htmlFor="links-domain">
            {t("links.customDomain")}
          </label>
          <input
            id="links-domain"
            type="text"
            value={customDomain}
            onChange={(e) => setCustomDomain(e.target.value)}
            placeholder="links.myrestaurant.com"
            className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm outline-none focus:border-foreground/40"
          />
          <p className="text-xs text-foreground/50">{t("links.customDomainHint")}</p>
        </div>
      </section>

      <p className="rounded-xl border border-foreground/10 bg-foreground/[0.03] px-3 py-2 text-xs text-foreground/60">
        {t("links.translationHint")}
      </p>

      <section className="space-y-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <h2 className="text-sm font-semibold text-foreground">{t("links.profile")}</h2>

        <div className="flex flex-wrap items-center gap-4">
          <div className="size-16 overflow-hidden rounded-full border border-foreground/15 bg-foreground/5">
            {avatarPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarPreview}
                alt=""
                className="size-full object-cover"
              />
            ) : null}
          </div>
          <div className="space-y-2">
            <label className="inline-flex cursor-pointer items-center rounded-xl border border-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5">
              {avatarUploading ? t("links.avatarUploading") : t("links.avatarUpload")}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={avatarUploading}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  void onAvatarChange(file);
                  e.target.value = "";
                }}
              />
            </label>
            {avatarUrl ? (
              <button
                type="button"
                className="block text-xs text-foreground/60 underline-offset-2 hover:underline"
                onClick={() => setAvatarUrl(null)}
              >
                {t("links.avatarRemove")}
              </button>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="links-title">
            {t("links.displayTitle")}
          </label>
          <input
            id="links-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm outline-none focus:border-foreground/40"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="links-bio">
            {t("links.bio")}
          </label>
          <textarea
            id="links-bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={280}
            rows={3}
            className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm outline-none focus:border-foreground/40"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="links-theme">
            {t("links.theme")}
          </label>
          <select
            id="links-theme"
            value={themeId}
            onChange={(e) =>
              setThemeId(normalizeLinkPageThemeId(e.target.value))
            }
            className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm outline-none focus:border-foreground/40"
          >
            {LINK_PAGE_THEME_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {t(opt.labelKey)}
              </option>
            ))}
          </select>
        </div>
      </section>

      {themeId === "maxcreme" ? (
        <section className="space-y-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              {t("links.themeMediaSection")}
            </h2>
            <p className="mt-1 text-xs text-foreground/50">{t("links.themeMediaHint")}</p>
          </div>

          {(
            [
              {
                key: "heroImageUrl" as const,
                label: t("links.themeMediaHero"),
                preview: themeMedia.heroImageUrl,
              },
              {
                key: "featureImageUrl" as const,
                label: t("links.themeMediaFeature"),
                preview: themeMedia.featureImageUrl,
              },
            ] as const
          ).map((slot) => {
            const previewUrl = publicAssetUrl(slot.preview);
            const uploading = themeMediaUploading === slot.key;
            return (
              <div key={slot.key} className="space-y-2">
                <p className="text-sm font-medium">{slot.label}</p>
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt=""
                    className="max-h-40 w-full rounded-xl border border-foreground/10 object-cover"
                  />
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center rounded-xl border border-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5">
                    {uploading ? t("links.themeMediaUploading") : t("links.themeMediaUpload")}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={Boolean(themeMediaUploading)}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        void uploadThemeMediaSlot(slot.key, file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {slot.preview ? (
                    <button
                      type="button"
                      className="text-xs text-foreground/60 underline-offset-2 hover:underline"
                      onClick={() => clearThemeMediaSlot(slot.key)}
                    >
                      {t("links.themeMediaRemove")}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}

          <div className="space-y-2">
            <p className="text-sm font-medium">{t("links.themeMediaTiles")}</p>
            <p className="text-xs text-foreground/50">{t("links.themeMediaTilesHint")}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {Array.from({ length: LINK_PAGE_THEME_TILE_IMAGES_MAX }, (_, index) => {
                const key = themeMedia.tileImageUrls[index] ?? null;
                const previewUrl = publicAssetUrl(key);
                const slotId = `tile-${index}` as const;
                const uploading = themeMediaUploading === slotId;
                return (
                  <div
                    key={slotId}
                    className="space-y-2 rounded-xl border border-foreground/10 p-2"
                  >
                    <div className="aspect-[4/3] overflow-hidden rounded-lg bg-foreground/5">
                      {previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={previewUrl} alt="" className="size-full object-cover" />
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex cursor-pointer items-center rounded-lg border border-foreground/15 px-2 py-1 text-xs font-medium hover:bg-foreground/5">
                        {uploading
                          ? t("links.themeMediaUploading")
                          : t("links.themeMediaUpload")}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={Boolean(themeMediaUploading)}
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            void uploadThemeMediaSlot(slotId, file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {key ? (
                        <button
                          type="button"
                          className="text-xs text-foreground/60 underline-offset-2 hover:underline"
                          onClick={() => clearThemeMediaSlot(slotId)}
                        >
                          {t("links.themeMediaRemove")}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      <section className="space-y-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">{t("links.links")}</h2>
          <button
            type="button"
            className="rounded-xl border border-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5"
            onClick={() =>
              setLinks((prev) => [
                ...prev,
                { id: newLinkId(), title: "", url: "https://", enabled: true },
              ])
            }
          >
            {t("links.addLink")}
          </button>
        </div>

        {links.length === 0 ? (
          <p className="text-sm text-foreground/50">{t("links.empty")}</p>
        ) : (
          <ul className="space-y-3">
            {links.map((link, index) => (
              <li
                key={link.id}
                className="space-y-2 rounded-xl border border-foreground/10 p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    checked={link.enabled}
                    onChange={(e) =>
                      updateLink(link.id, { enabled: e.target.checked })
                    }
                    className="size-4 accent-foreground"
                    aria-label={t("links.linkEnabled")}
                  />
                  <input
                    value={link.title}
                    onChange={(e) =>
                      updateLink(link.id, { title: e.target.value })
                    }
                    placeholder={t("links.linkTitle")}
                    className="min-w-0 flex-1 rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-sm outline-none focus:border-foreground/40"
                  />
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveLink(link.id, -1)}
                      className="rounded-lg border border-foreground/10 px-2 py-1 text-xs disabled:opacity-40"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={index === links.length - 1}
                      onClick={() => moveLink(link.id, 1)}
                      className="rounded-lg border border-foreground/10 px-2 py-1 text-xs disabled:opacity-40"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLinks((prev) => prev.filter((l) => l.id !== link.id))
                      }
                      className="rounded-lg border border-red-500/20 px-2 py-1 text-xs text-red-700 dark:text-red-300"
                    >
                      {t("common.delete")}
                    </button>
                  </div>
                </div>
                <input
                  value={link.url}
                  onChange={(e) => updateLink(link.id, { url: e.target.value })}
                  placeholder="https://"
                  className="w-full rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-sm outline-none focus:border-foreground/40"
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {t("links.contactSection")}
          </h2>
          <p className="mt-1 text-xs text-foreground/50">{t("links.contactHint")}</p>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="links-address">
            {t("links.address")}
          </label>
          <input
            id="links-address"
            value={contact.address}
            onChange={(e) => patchContact({ address: e.target.value })}
            maxLength={240}
            className={INPUT_CLASS}
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="links-map-url">
            {t("links.mapUrl")}
          </label>
          <input
            id="links-map-url"
            value={contact.mapUrl}
            onChange={(e) => patchContact({ mapUrl: e.target.value })}
            placeholder="https://"
            className={INPUT_CLASS}
          />
          <p className="text-xs text-foreground/50">{t("links.mapUrlHint")}</p>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="links-phone">
            {t("links.phone")}
          </label>
          <input
            id="links-phone"
            type="tel"
            value={contact.phone}
            onChange={(e) => patchContact({ phone: e.target.value })}
            maxLength={32}
            placeholder="+7 777 111 51 00"
            className={INPUT_CLASS}
          />
        </div>

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={contact.hours.length === 7}
              onChange={(e) =>
                patchContact({ hours: e.target.checked ? defaultHoursWeek() : [] })
              }
              className="size-4 accent-foreground"
            />
            {t("links.hoursShow")}
          </label>
          {contact.hours.length === 7 ? (
            <div className="space-y-2">
              {contact.hours.map((day, i) => (
                <div key={DAY_KEYS[i]} className="flex flex-wrap items-center gap-2">
                  <span className="w-28 text-sm text-foreground/80">{t(DAY_KEYS[i]!)}</span>
                  <input
                    type="time"
                    value={day.open}
                    disabled={day.closed}
                    onChange={(e) => updateHours(i, { open: e.target.value })}
                    className="rounded-lg border border-foreground/15 bg-background px-2 py-1 text-sm disabled:opacity-40"
                  />
                  <span className="text-foreground/40">–</span>
                  <input
                    type="time"
                    value={day.close}
                    disabled={day.closed}
                    onChange={(e) => updateHours(i, { close: e.target.value })}
                    className="rounded-lg border border-foreground/15 bg-background px-2 py-1 text-sm disabled:opacity-40"
                  />
                  <label className="flex items-center gap-1.5 text-xs text-foreground/70">
                    <input
                      type="checkbox"
                      checked={day.closed}
                      onChange={(e) =>
                        updateHours(i, {
                          closed: e.target.checked,
                          open: e.target.checked ? "" : day.open || "10:00",
                          close: e.target.checked ? "" : day.close || "23:00",
                        })
                      }
                      className="size-3.5 accent-foreground"
                    />
                    {t("links.hoursClosed")}
                  </label>
                </div>
              ))}
              <button
                type="button"
                className="text-xs text-foreground/60 underline-offset-2 hover:underline"
                onClick={() =>
                  patchContact({
                    hours: contact.hours.map(() => ({ ...contact.hours[0]! })),
                  })
                }
              >
                {t("links.hoursCopyMonday")}
              </button>
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">{t("links.socialsTitle")}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {LINK_PAGE_SOCIAL_KEYS.map((key) => (
              <input
                key={key}
                value={contact.socials[key]}
                onChange={(e) =>
                  patchContact({
                    socials: { ...contact.socials, [key]: e.target.value },
                  })
                }
                placeholder={`${SOCIAL_LABELS[key]} https://`}
                aria-label={SOCIAL_LABELS[key]}
                className={INPUT_CLASS}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {t("links.reserveSection")}
          </h2>
          <p className="mt-1 text-xs text-foreground/50">{t("links.reserveHint")}</p>
        </div>

        <label className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{t("links.reserveEnabled")}</span>
          <input
            type="checkbox"
            checked={contact.reservation.enabled}
            onChange={(e) => patchReservation({ enabled: e.target.checked })}
            className="size-4 accent-foreground"
          />
        </label>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="links-reserve-phone">
            {t("links.reserveWhatsapp")}
          </label>
          <input
            id="links-reserve-phone"
            type="tel"
            value={contact.reservation.whatsappPhone}
            onChange={(e) => patchReservation({ whatsappPhone: e.target.value })}
            placeholder="+7 777 111 51 00"
            className={INPUT_CLASS}
          />
          <p className="text-xs text-foreground/50">{t("links.reserveWhatsappHint")}</p>
        </div>

        {translationLangs.length > 0 ? (
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="links-reserve-lang">
              {t("links.reserveMessageLang")}
            </label>
            <select
              id="links-reserve-lang"
              value={contact.reservation.messageLang}
              onChange={(e) => patchReservation({ messageLang: e.target.value })}
              className={INPUT_CLASS}
            >
              {translationLangs.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium">{t("links.reserveSeating")}</h3>
              <p className="text-xs text-foreground/50">{t("links.reserveSeatingHint")}</p>
            </div>
            <button
              type="button"
              disabled={contact.reservation.seatingOptions.length >= 8}
              className="rounded-xl border border-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5 disabled:opacity-40"
              onClick={() =>
                patchReservation({
                  seatingOptions: [
                    ...contact.reservation.seatingOptions,
                    { id: newLinkId(), title: "", translations: [] },
                  ],
                })
              }
            >
              {t("links.reserveSeatingAdd")}
            </button>
          </div>
          {contact.reservation.seatingOptions.map((seat, index, arr) => (
            <div key={seat.id} className="flex items-center gap-2">
              <input
                value={seat.title}
                maxLength={40}
                onChange={(e) => updateSeat(seat.id, e.target.value)}
                placeholder={t("links.reserveSeatingPlaceholder")}
                className="min-w-0 flex-1 rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-sm outline-none focus:border-foreground/40"
              />
              <button
                type="button"
                disabled={index === 0}
                onClick={() => moveSeat(seat.id, -1)}
                className="rounded-lg border border-foreground/10 px-2 py-1 text-xs disabled:opacity-40"
              >
                ↑
              </button>
              <button
                type="button"
                disabled={index === arr.length - 1}
                onClick={() => moveSeat(seat.id, 1)}
                className="rounded-lg border border-foreground/10 px-2 py-1 text-xs disabled:opacity-40"
              >
                ↓
              </button>
              <button
                type="button"
                onClick={() =>
                  patchReservation({
                    seatingOptions: arr.filter((s) => s.id !== seat.id),
                  })
                }
                className="rounded-lg border border-red-500/20 px-2 py-1 text-xs text-red-700 dark:text-red-300"
              >
                {t("common.delete")}
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{t("links.offersSection")}</h2>
          <p className="mt-1 text-xs text-foreground/50">{t("links.offersHint")}</p>
        </div>

        <label className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{t("links.offersEnabled")}</span>
          <input
            type="checkbox"
            checked={contact.offers.enabled}
            onChange={(e) => patchOffers({ enabled: e.target.checked })}
            className="size-4 accent-foreground"
          />
        </label>

        {contact.offers.enabled &&
        contact.reservation.whatsappPhone.replace(/\D/g, "").length < 8 ? (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            {t("links.offersNoPhone")}
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="links-offers-banner-title">
              {t("links.offersBannerTitle")}
            </label>
            <input
              id="links-offers-banner-title"
              value={contact.offers.banner.title}
              maxLength={LINK_PAGE_OFFERS_BANNER_TITLE_MAX}
              onChange={(e) => patchOfferBanner({ title: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="links-offers-banner-subtitle">
              {t("links.offersBannerSubtitle")}
            </label>
            <input
              id="links-offers-banner-subtitle"
              value={contact.offers.banner.subtitle}
              maxLength={LINK_PAGE_OFFERS_BANNER_SUBTITLE_MAX}
              onChange={(e) => patchOfferBanner({ subtitle: e.target.value })}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t("links.offersAccentColor")}</p>
          <div className="flex flex-wrap items-center gap-2">
            {OFFER_COLOR_PRESETS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                onClick={() => patchOfferBanner({ accentColor: color })}
                className={`size-7 rounded-full border-2 ${
                  contact.offers.banner.accentColor === color
                    ? "border-foreground"
                    : "border-foreground/15"
                }`}
                style={{ background: color }}
              />
            ))}
            <input
              type="color"
              aria-label={t("links.offersAccentColor")}
              value={contact.offers.banner.accentColor || OFFER_COLOR_PRESETS[0]}
              onChange={(e) => patchOfferBanner({ accentColor: e.target.value })}
              className="h-7 w-10 cursor-pointer rounded border border-foreground/15 bg-background p-0"
            />
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t("links.offersBannerImage")}</p>
          <div className="flex flex-wrap items-center gap-4">
            <div
              className="aspect-[2/1] w-40 overflow-hidden rounded-xl border border-foreground/15 bg-foreground/5"
              style={
                contact.offers.banner.accentColor
                  ? { background: contact.offers.banner.accentColor }
                  : undefined
              }
            >
              {contact.offers.banner.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={publicAssetUrl(contact.offers.banner.imageUrl) ?? ""}
                  alt=""
                  className="size-full object-cover"
                />
              ) : null}
            </div>
            <div className="space-y-2">
              <label className="inline-flex cursor-pointer items-center rounded-xl border border-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5">
                {offerImageUploading
                  ? t("links.offersImageUploading")
                  : t("links.offersImageUpload")}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={offerImageUploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    void onOfferImageChange(file);
                    e.target.value = "";
                  }}
                />
              </label>
              {contact.offers.banner.imageUrl ? (
                <button
                  type="button"
                  className="block text-xs text-foreground/60 underline-offset-2 hover:underline"
                  onClick={() => patchOfferBanner({ imageUrl: "" })}
                >
                  {t("links.offersImageRemove")}
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium">{t("links.offersList")}</h3>
              <p className="text-xs text-foreground/50">{t("links.offersListHint")}</p>
            </div>
            <button
              type="button"
              disabled={contact.offers.items.length >= LINK_PAGE_OFFERS_MAX}
              className="rounded-xl border border-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5 disabled:opacity-40"
              onClick={() =>
                patchOffers({
                  items: [
                    ...contact.offers.items,
                    {
                      id: newLinkId(),
                      title: "",
                      description: "",
                      details: "",
                      images: [],
                      message: "",
                      translations: [],
                    },
                  ],
                })
              }
            >
              {t("links.offersAdd")}
            </button>
          </div>
          {contact.offers.items.map((offer, index, arr) => (
            <div
              key={offer.id}
              className="space-y-2 rounded-xl border border-foreground/10 bg-background p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  value={offer.title}
                  maxLength={LINK_PAGE_OFFER_TITLE_MAX}
                  onChange={(e) => updateOffer(offer.id, { title: e.target.value })}
                  placeholder={t("links.offersItemTitlePlaceholder")}
                  className="min-w-0 flex-1 rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-sm outline-none focus:border-foreground/40"
                />
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => moveOffer(offer.id, -1)}
                  className="rounded-lg border border-foreground/10 px-2 py-1 text-xs disabled:opacity-40"
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={index === arr.length - 1}
                  onClick={() => moveOffer(offer.id, 1)}
                  className="rounded-lg border border-foreground/10 px-2 py-1 text-xs disabled:opacity-40"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patchOffers({ items: arr.filter((o) => o.id !== offer.id) })
                  }
                  className="rounded-lg border border-red-500/20 px-2 py-1 text-xs text-red-700 dark:text-red-300"
                >
                  {t("common.delete")}
                </button>
              </div>
              <input
                value={offer.description}
                maxLength={LINK_PAGE_OFFER_DESCRIPTION_MAX}
                onChange={(e) => updateOffer(offer.id, { description: e.target.value })}
                placeholder={t("links.offersItemDescriptionPlaceholder")}
                className="w-full rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-sm outline-none focus:border-foreground/40"
              />
              <textarea
                value={offer.details}
                maxLength={LINK_PAGE_OFFER_DETAILS_MAX}
                rows={5}
                onChange={(e) => updateOffer(offer.id, { details: e.target.value })}
                placeholder={t("links.offersItemDetailsPlaceholder")}
                className="w-full rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-sm outline-none focus:border-foreground/40"
              />
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-foreground/70">
                  {t("links.offersItemImages")} ({offer.images.length}/{LINK_PAGE_OFFER_IMAGES_MAX})
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {offer.images.map((key, imageIndex) => (
                    <div
                      key={`${key}-${imageIndex}`}
                      className="relative size-16 overflow-hidden rounded-lg border border-foreground/15 bg-foreground/5"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={publicAssetUrl(key) ?? ""}
                        alt=""
                        className="size-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label={t("links.offersImageRemove")}
                        onClick={() =>
                          updateOffer(offer.id, {
                            images: offer.images.filter((_, i) => i !== imageIndex),
                          })
                        }
                        className="absolute right-0.5 top-0.5 flex size-5 items-center justify-center rounded-full bg-black/60 text-xs leading-none text-white"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {offer.images.length < LINK_PAGE_OFFER_IMAGES_MAX ? (
                    <label className="inline-flex size-16 cursor-pointer items-center justify-center rounded-lg border border-dashed border-foreground/25 text-center text-[11px] text-foreground/60 hover:bg-foreground/5">
                      {offerGalleryUploading === offer.id
                        ? t("links.offersImageUploading")
                        : t("links.offersItemAddImage")}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={offerGalleryUploading !== null}
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          void onOfferGalleryImageChange(offer.id, file);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  ) : null}
                </div>
              </div>
              <textarea
                value={offer.message}
                maxLength={LINK_PAGE_OFFER_MESSAGE_MAX}
                rows={2}
                onChange={(e) => updateOffer(offer.id, { message: e.target.value })}
                placeholder={t("links.offersItemMessagePlaceholder")}
                className="w-full rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-sm outline-none focus:border-foreground/40"
              />
            </div>
          ))}
          {contact.offers.items.length > 0 ? (
            <p className="text-xs text-foreground/50">{t("links.offersItemMessageHint")}</p>
          ) : null}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{t("links.reviewSection")}</h2>
          <p className="mt-1 text-xs text-foreground/50">{t("links.reviewHint")}</p>
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="links-review-url">
            {t("links.reviewUrl")}
          </label>
          <input
            id="links-review-url"
            type="url"
            value={contact.review.url}
            onChange={(e) => patchContact({ review: { url: e.target.value } })}
            placeholder="https://guest-menu.loyaltering.online/location-id/review"
            className={INPUT_CLASS}
          />
          <p className="text-xs text-foreground/50">{t("links.reviewUrlHint")}</p>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {t("links.serviceFeeSection")}
          </h2>
          <p className="mt-1 text-xs text-foreground/50">{t("links.serviceFeeHint")}</p>
        </div>

        <label className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{t("links.serviceFeeEnabled")}</span>
          <input
            type="checkbox"
            checked={contact.serviceFee.enabled}
            onChange={(e) => patchServiceFee({ enabled: e.target.checked })}
            className="size-4 accent-foreground"
          />
        </label>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="links-service-fee-percent">
            {t("links.serviceFeePercent")}
          </label>
          <input
            id="links-service-fee-percent"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={serviceFeePercentText}
            onChange={(e) => {
              const raw = e.target.value.replace(/[^\d.,]/g, "");
              updateServiceFeePercentText(raw);
              const trimmed = raw.trim();
              if (trimmed === "" || trimmed === "." || trimmed === "," || trimmed === "-") {
                patchServiceFee({ percent: 0 });
                return;
              }
              patchServiceFee({ percent: serviceFeePercentFromRaw(trimmed) });
            }}
            onBlur={() => {
              const percent = serviceFeePercentFromRaw(serviceFeePercentTextRef.current);
              patchServiceFee({ percent });
              updateServiceFeePercentText(String(percent));
            }}
            className={INPUT_CLASS}
          />
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-foreground px-4 py-2.5 text-sm font-semibold text-background disabled:opacity-50"
        >
          {pending ? t("links.saving") : t("common.save")}
        </button>
      </div>
    </form>
  );
}
