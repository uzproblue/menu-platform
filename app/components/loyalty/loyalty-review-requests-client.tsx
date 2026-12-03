"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  BellRingIcon,
  CheckCircle2Icon,
  CircleAlertIcon,
  LanguagesIcon,
  MessageCircleIcon,
  SendIcon,
  SparklesIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  REVIEW_BODY_MAX,
  REVIEW_REQUEST_CHANNELS,
  REVIEW_TITLE_MAX,
  type ReviewChannelSetting,
  type ReviewRequestConfig,
  type ReviewTranslation,
} from "@/lib/loyalty-api/review-requests";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useI18n } from "../i18n-provider";

const SOURCE_LANGS = ["RU", "EN", "UZ", "KZ", "KG", "CN"] as const;

const LANG_LABELS: Record<string, string> = {
  RU: "Русский",
  EN: "English",
  UZ: "O‘zbekcha",
  KZ: "Қазақша",
  KG: "Кыргызча",
  CN: "中文",
};

const CHANNEL_ICONS: Record<string, LucideIcon> = {
  webpush: BellRingIcon,
  whatsapp: MessageCircleIcon,
  telegram: SendIcon,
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
  const [activeLang, setActiveLang] = useState<string | null>(null);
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
  const currentLang =
    activeLang && draft.translations[activeLang] ? activeLang : (translationEntries[0]?.[0] ?? null);

  const langItems = SOURCE_LANGS.map((code) => ({ value: code, label: langLabel(code) }));

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-52 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }
  if (loadError) {
    return (
      <Alert variant="destructive">
        <CircleAlertIcon />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          <span>{loadError}</span>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            {t("reviewRequests.retry")}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Label htmlFor="review-request-enabled" className="text-base font-semibold">
                {t("reviewRequests.enabled")}
              </Label>
              <Badge variant={draft.enabled ? "default" : "secondary"}>
                {draft.enabled ? t("reviewRequests.on") : t("reviewRequests.off")}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">{t("reviewRequests.enabledHint")}</p>
          </div>
          <Switch
            id="review-request-enabled"
            checked={draft.enabled}
            onCheckedChange={(checked) => patch({ enabled: checked })}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("reviewRequests.channelsTitle")}</CardTitle>
          <CardDescription>{t("reviewRequests.channelsHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-2">
            {draft.channels.map((setting, index) => {
              const Icon = CHANNEL_ICONS[setting.channel] ?? BellRingIcon;
              return (
                <li
                  key={setting.channel}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border border-foreground/10 px-3 py-2.5 transition-opacity",
                    !setting.enabled && "opacity-60",
                  )}
                >
                  <Badge variant="outline" className="size-6 justify-center rounded-full p-0">
                    {index + 1}
                  </Badge>
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <Label
                    htmlFor={`review-channel-${setting.channel}`}
                    className="flex min-w-0 flex-1 flex-col items-start gap-0.5"
                  >
                    <span className="font-medium">
                      {t(`reviewRequests.channel.${setting.channel}`)}
                    </span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {t(`reviewRequests.channelHint.${setting.channel}`)}
                    </span>
                  </Label>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => moveChannel(index, -1)}
                      disabled={index === 0}
                      aria-label={t("reviewRequests.moveUp")}
                    >
                      <ArrowUpIcon />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => moveChannel(index, 1)}
                      disabled={index === draft.channels.length - 1}
                      aria-label={t("reviewRequests.moveDown")}
                    >
                      <ArrowDownIcon />
                    </Button>
                  </div>
                  <Switch
                    id={`review-channel-${setting.channel}`}
                    checked={setting.enabled}
                    onCheckedChange={(checked) => toggleChannel(index, checked)}
                  />
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("reviewRequests.messageTitle")}</CardTitle>
          <CardDescription>{t("reviewRequests.messageHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t("reviewRequests.sourceLang")}</Label>
            <Select
              value={draft.sourceLang}
              items={langItems}
              onValueChange={(value) => {
                if (value) patchSource({ sourceLang: value });
              }}
            >
              <SelectTrigger className="w-full sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {langItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="review-request-title">{t("reviewRequests.titleLabel")}</Label>
            <Input
              id="review-request-title"
              value={draft.sourceTitle}
              maxLength={REVIEW_TITLE_MAX}
              onChange={(e) => patchSource({ sourceTitle: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              {draft.sourceTitle.length}/{REVIEW_TITLE_MAX} · {t("reviewRequests.titleHint")}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="review-request-body">{t("reviewRequests.bodyLabel")}</Label>
            <Textarea
              id="review-request-body"
              value={draft.sourceBody}
              maxLength={REVIEW_BODY_MAX}
              rows={4}
              onChange={(e) => patchSource({ sourceBody: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              {draft.sourceBody.length}/{REVIEW_BODY_MAX} · {t("reviewRequests.linkHint")}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LanguagesIcon className="size-4" aria-hidden />
            {t("reviewRequests.translationsTitle")}
          </CardTitle>
          <CardDescription>{t("reviewRequests.translationsHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              onClick={() => void translateNow()}
              disabled={!sourceReady || translating}
            >
              <SparklesIcon data-icon="inline-start" />
              {translating ? t("reviewRequests.translating") : t("reviewRequests.translate")}
            </Button>
          </div>

          {translationEntries.length === 0 ? (
            <p className="rounded-xl border border-dashed border-foreground/15 px-4 py-6 text-center text-sm text-muted-foreground">
              {t("reviewRequests.translationsEmpty")}
            </p>
          ) : (
            <Tabs value={currentLang ?? undefined} onValueChange={(value) => setActiveLang(String(value))}>
              <TabsList className="h-auto flex-wrap">
                {translationEntries.map(([lang]) => (
                  <TabsTrigger key={lang} value={lang}>
                    {lang}
                  </TabsTrigger>
                ))}
              </TabsList>
              {translationEntries.map(([lang, copy]) => (
                <TabsContent key={lang} value={lang} className="mt-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{langLabel(lang)}</span>
                    {copy.manual ? (
                      <span className="flex items-center gap-2">
                        <Badge variant="secondary">{t("reviewRequests.manual")}</Badge>
                        <Button variant="link" size="sm" onClick={() => resetTranslation(lang)}>
                          {t("reviewRequests.resetAuto")}
                        </Button>
                      </span>
                    ) : (
                      <Badge variant="outline">{t("reviewRequests.auto")}</Badge>
                    )}
                  </div>
                  <Input
                    value={copy.title}
                    maxLength={REVIEW_TITLE_MAX}
                    onChange={(e) => editTranslation(lang, "title", e.target.value)}
                    aria-label={`${lang} ${t("reviewRequests.titleLabel")}`}
                  />
                  <Textarea
                    value={copy.body}
                    maxLength={REVIEW_BODY_MAX}
                    rows={3}
                    onChange={(e) => editTranslation(lang, "body", e.target.value)}
                    aria-label={`${lang} ${t("reviewRequests.bodyLabel")}`}
                  />
                </TabsContent>
              ))}
            </Tabs>
          )}
        </CardContent>
      </Card>

      {notice ? (
        <Alert
          variant={notice.kind === "error" ? "destructive" : "default"}
          role="status"
          className={cn(
            notice.kind === "ok" && "border-emerald-500/30 bg-emerald-500/10",
            notice.kind === "warn" && "border-amber-500/30 bg-amber-500/10",
          )}
        >
          {notice.kind === "ok" ? (
            <CheckCircle2Icon className="text-emerald-600" />
          ) : notice.kind === "warn" ? (
            <TriangleAlertIcon className="text-amber-600" />
          ) : (
            <CircleAlertIcon />
          )}
          <AlertDescription>{notice.text}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex justify-end">
        <Button size="lg" onClick={() => void save()} disabled={saving}>
          {saving ? t("reviewRequests.saving") : t("common.save")}
        </Button>
      </div>
    </div>
  );
}
