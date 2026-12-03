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
  LINK_PAGE_SOCIAL_KEYS,
  type LinkPageContact,
  type LinkPageSocialKey,
} from "@/lib/link-page-contact";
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
  const [contact, setContact] = useState<LinkPageContact>(emptyLinkPageContact());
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
          contact: {
            ...contact,
            serviceFee,
            reservation: {
              ...contact.reservation,
              seatingOptions: contact.reservation.seatingOptions.filter((s) =>
                s.title.trim(),
              ),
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
