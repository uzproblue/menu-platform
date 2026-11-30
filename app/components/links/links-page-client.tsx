"use client";

import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/app/components/i18n-provider";
import {
  LINK_PAGE_THEME_OPTIONS,
  normalizeLinkPageThemeId,
  type LinkPageThemeId,
} from "@/lib/link-page-theme";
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
