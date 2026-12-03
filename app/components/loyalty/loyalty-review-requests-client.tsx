"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  REVIEW_BODY_MAX,
  REVIEW_REQUEST_CHANNELS,
  REVIEW_TITLE_MAX,
  type ReviewChannelSetting,
  type ReviewRequestConfig,
  type ReviewTranslation,
} from "@/lib/loyalty-api/review-requests";
import { useI18n } from "../i18n-provider";

const INPUT_CLASS =
  "w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm outline-none focus:border-foreground/40";

const SOURCE_LANGS = ["RU", "EN", "UZ", "KZ", "KG", "CN"] as const;

const LANG_LABELS: Record<string, string> = {
  RU: "Русский",
  EN: "English",
  UZ: "O‘zbekcha",
  KZ: "Қазақша",
  KG: "Кыргызча",
  CN: "中文",
};

type Draft = Omit<ReviewRequestConfig, "restaurantId">;

const EMPTY_DRAFT: Draft = {
  enabled: false,
  channels: REVIEW_REQUEST_CHANNELS.map((channel) => ({ channel, enabled: true })),
  sourceLang: "RU",
  sourceTitle: "",
  sourceBody: "",
  translations: {},
};

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string; error?: string };
    return data.message ?? data.error ?? fallback;
  } catch {
    return fallback;
  }
}

function langLabel(code: string): string {
  return LANG_LABELS[code] ? `${code} · ${LANG_LABELS[code]}` : code;
}

export function LoyaltyReviewRequestsClient() {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Source copy changed (or a translation was reset) since the last translate: re-translate on save. */
  const [needsTranslate, setNeedsTranslate] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "warn" | "error"; text: string } | null>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/settings/loyalty/review-requests", { cache: "no-store" });
      if (!res.ok) {
        setLoadError(await readErrorMessage(res, t("reviewRequests.loadFailed")));
        return;
      }
      const data = (await res.json()) as { config?: ReviewRequestConfig };
      if (data.config) {
        const { restaurantId: _ignored, ...rest } = data.config;
        void _ignored;
        setDraft(rest);
        setNeedsTranslate(
          Object.keys(rest.translations).length === 0 &&
            Boolean(rest.sourceTitle && rest.sourceBody),
        );
      }
    } catch {
      setLoadError(t("reviewRequests.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = useCallback((next: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
    setNotice(null);
  }, []);

  const patchSource = (next: Partial<Pick<Draft, "sourceLang" | "sourceTitle" | "sourceBody">>) => {
    patch(next);
    setNeedsTranslate(true);
  };

  const moveChannel = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.channels.length) return;
    const next = [...draft.channels];
    [next[index], next[target]] = [next[target]!, next[index]!];
    patch({ channels: next });
  };

  const toggleChannel = (index: number, enabled: boolean) => {
    patch({
      channels: draft.channels.map((c, i): ReviewChannelSetting =>
        i === index ? { ...c, enabled } : c,
      ),
    });
  };

  const editTranslation = (lang: string, field: "title" | "body", value: string) => {
    const current = draft.translations[lang];
    if (!current) return;
    patch({
      translations: {
        ...draft.translations,
        [lang]: { ...current, [field]: value, manual: true },
      },
    });
  };

  const resetTranslation = (lang: string) => {
    const current = draft.translations[lang];
    if (!current) return;
    patch({
      translations: { ...draft.translations, [lang]: { title: current.title, body: current.body } },
    });
    setNeedsTranslate(true);
  };

  const sourceReady = draft.sourceTitle.trim() !== "" && draft.sourceBody.trim() !== "";

  async function translateNow() {
    setTranslating(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings/loyalty/review-requests/translate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sourceLang: draft.sourceLang,
          title: draft.sourceTitle,
          body: draft.sourceBody,
          translations: draft.translations,
        }),
      });
      if (!res.ok) {
        setNotice({
          kind: "error",
          text: await readErrorMessage(res, t("reviewRequests.translateFailed")),
        });
        return;
      }
      const data = (await res.json()) as {
        translations?: Record<string, ReviewTranslation>;
        synced?: boolean;
      };
      patch({ translations: data.translations ?? {} });
      setNeedsTranslate(false);
      setNotice(
        data.synced === false
          ? { kind: "warn", text: t("reviewRequests.translatePartial") }
          : { kind: "ok", text: t("reviewRequests.translated") },
      );
    } catch {
      setNotice({ kind: "error", text: t("reviewRequests.translateFailed") });
    } finally {
      setTranslating(false);
    }
  }

  async function save() {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings/loyalty/review-requests", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...draft, translate: needsTranslate && sourceReady }),
      });
      if (!res.ok) {
        setNotice({
          kind: "error",
          text: await readErrorMessage(res, t("reviewRequests.saveFailed")),
        });
        return;
      }
      const data = (await res.json()) as {
        config?: ReviewRequestConfig;
        translationSynced?: boolean | null;
      };
      if (data.config) {
        const { restaurantId: _ignored, ...rest } = data.config;
        void _ignored;
        setDraft(rest);
      }
      setNeedsTranslate(false);
      setNotice(
        data.translationSynced === false
          ? { kind: "warn", text: t("reviewRequests.savedPartial") }
          : { kind: "ok", text: t("reviewRequests.saved") },
      );
    } catch {
      setNotice({ kind: "error", text: t("reviewRequests.saveFailed") });
    } finally {
      setSaving(false);
    }
  }

  const translationEntries = useMemo(
    () => Object.entries(draft.translations).sort(([a], [b]) => a.localeCompare(b)),
    [draft.translations],
  );

  if (loading) {
    return <p className="text-sm text-foreground/60">{t("reviewRequests.loading")}</p>;
  }
  if (loadError) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-red-600">{loadError}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-xl border border-foreground/15 px-3 py-2 text-sm"
        >
          {t("reviewRequests.retry")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex items-start justify-between gap-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{t("reviewRequests.enabled")}</h2>
          <p className="mt-1 text-xs text-foreground/50">{t("reviewRequests.enabledHint")}</p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => patch({ enabled: e.target.checked })}
            className="size-4"
          />
          {draft.enabled ? t("reviewRequests.on") : t("reviewRequests.off")}
        </label>
      </section>

      <section className="space-y-3 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {t("reviewRequests.channelsTitle")}
          </h2>
          <p className="mt-1 text-xs text-foreground/50">{t("reviewRequests.channelsHint")}</p>
        </div>
        <ol className="space-y-2">
          {draft.channels.map((setting, index) => (
            <li
              key={setting.channel}
              className="flex items-center gap-3 rounded-xl border border-foreground/10 px-3 py-2"
            >
              <span className="w-5 text-center text-xs font-semibold text-foreground/50">
                {index + 1}
              </span>
              <label className="flex flex-1 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={setting.enabled}
                  onChange={(e) => toggleChannel(index, e.target.checked)}
                  className="size-4"
                />
                <span className="font-medium">
                  {t(`reviewRequests.channel.${setting.channel}`)}
                </span>
                <span className="text-xs text-foreground/50">
                  {t(`reviewRequests.channelHint.${setting.channel}`)}
                </span>
              </label>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => moveChannel(index, -1)}
                  disabled={index === 0}
                  aria-label={t("reviewRequests.moveUp")}
                  className="rounded-lg border border-foreground/15 px-2 py-1 text-xs disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveChannel(index, 1)}
                  disabled={index === draft.channels.length - 1}
                  aria-label={t("reviewRequests.moveDown")}
                  className="rounded-lg border border-foreground/15 px-2 py-1 text-xs disabled:opacity-30"
                >
                  ↓
                </button>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-4 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {t("reviewRequests.messageTitle")}
          </h2>
          <p className="mt-1 text-xs text-foreground/50">{t("reviewRequests.messageHint")}</p>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="review-request-lang">
            {t("reviewRequests.sourceLang")}
          </label>
          <select
            id="review-request-lang"
            value={draft.sourceLang}
            onChange={(e) => patchSource({ sourceLang: e.target.value })}
            className={INPUT_CLASS}
          >
            {SOURCE_LANGS.map((code) => (
              <option key={code} value={code}>
                {langLabel(code)}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="review-request-title">
            {t("reviewRequests.titleLabel")}
          </label>
          <input
            id="review-request-title"
            value={draft.sourceTitle}
            maxLength={REVIEW_TITLE_MAX}
            onChange={(e) => patchSource({ sourceTitle: e.target.value })}
            className={INPUT_CLASS}
          />
          <p className="text-xs text-foreground/50">
            {draft.sourceTitle.length}/{REVIEW_TITLE_MAX} · {t("reviewRequests.titleHint")}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="review-request-body">
            {t("reviewRequests.bodyLabel")}
          </label>
          <textarea
            id="review-request-body"
            value={draft.sourceBody}
            maxLength={REVIEW_BODY_MAX}
            rows={4}
            onChange={(e) => patchSource({ sourceBody: e.target.value })}
            className={INPUT_CLASS}
          />
          <p className="text-xs text-foreground/50">
            {draft.sourceBody.length}/{REVIEW_BODY_MAX} · {t("reviewRequests.linkHint")}
          </p>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-foreground/10 bg-background/60 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              {t("reviewRequests.translationsTitle")}
            </h2>
            <p className="mt-1 text-xs text-foreground/50">
              {t("reviewRequests.translationsHint")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void translateNow()}
            disabled={!sourceReady || translating}
            className="rounded-xl border border-foreground/15 px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            {translating ? t("reviewRequests.translating") : t("reviewRequests.translate")}
          </button>
        </div>

        {translationEntries.length === 0 ? (
          <p className="text-sm text-foreground/50">{t("reviewRequests.translationsEmpty")}</p>
        ) : (
          <ul className="space-y-3">
            {translationEntries.map(([lang, copy]) => (
              <li key={lang} className="space-y-2 rounded-xl border border-foreground/10 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{langLabel(lang)}</span>
                  {copy.manual ? (
                    <span className="flex items-center gap-2 text-xs text-foreground/60">
                      {t("reviewRequests.manual")}
                      <button
                        type="button"
                        onClick={() => resetTranslation(lang)}
                        className="underline underline-offset-2"
                      >
                        {t("reviewRequests.resetAuto")}
                      </button>
                    </span>
                  ) : (
                    <span className="text-xs text-foreground/40">{t("reviewRequests.auto")}</span>
                  )}
                </div>
                <input
                  value={copy.title}
                  maxLength={REVIEW_TITLE_MAX}
                  onChange={(e) => editTranslation(lang, "title", e.target.value)}
                  aria-label={`${lang} ${t("reviewRequests.titleLabel")}`}
                  className={INPUT_CLASS}
                />
                <textarea
                  value={copy.body}
                  maxLength={REVIEW_BODY_MAX}
                  rows={3}
                  onChange={(e) => editTranslation(lang, "body", e.target.value)}
                  aria-label={`${lang} ${t("reviewRequests.bodyLabel")}`}
                  className={INPUT_CLASS}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {notice ? (
        <p
          role="status"
          className={
            notice.kind === "ok"
              ? "text-sm text-emerald-600"
              : notice.kind === "warn"
                ? "text-sm text-amber-600"
                : "text-sm text-red-600"
          }
        >
          {notice.text}
        </p>
      ) : null}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-xl bg-foreground px-4 py-2.5 text-sm font-semibold text-background disabled:opacity-50"
        >
          {saving ? t("reviewRequests.saving") : t("common.save")}
        </button>
      </div>
    </div>
  );
}
