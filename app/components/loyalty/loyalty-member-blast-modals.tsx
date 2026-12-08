"use client";

import { useEffect, useState } from "react";
import type {
  GuestBlastChannel,
  GuestBlastPreviewResponse,
} from "@/lib/loyalty-api/guests";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "../i18n-provider";

export type BlastSendPayload = {
  channel: GuestBlastChannel;
  message?: string;
  title?: string;
  url?: string;
  variants?: string[];
};

type BlastResult = {
  targeted: number;
  succeeded: number;
  failed: number;
  campaignId?: string;
  status?: string;
};

const CHANNELS: GuestBlastChannel[] = ["whatsapp", "telegram", "wallet", "webpush"];

function channelTitleKey(channel: GuestBlastChannel): string {
  if (channel === "whatsapp") return "loyalty.whatsappComposeTitle";
  if (channel === "telegram") return "loyalty.telegramComposeTitle";
  if (channel === "wallet") return "loyalty.walletComposeTitle";
  return "loyalty.webpushComposeTitle";
}

function estimateMinutes(count: number): number {
  return Math.max(1, Math.ceil((count * 18) / 60));
}

export function LoyaltyMemberBlastModals({
  selectedCount,
  pickerOpen,
  composeChannel,
  preview,
  previewLoading,
  previewError,
  sending,
  sendError,
  sendResult,
  onClosePicker,
  onPickChannel,
  onCloseCompose,
  onSend,
}: {
  selectedCount: number;
  pickerOpen: boolean;
  composeChannel: GuestBlastChannel | null;
  preview: GuestBlastPreviewResponse | null;
  previewLoading: boolean;
  previewError: string | null;
  sending: boolean;
  sendError: string | null;
  sendResult: BlastResult | null;
  onClosePicker: () => void;
  onPickChannel: (channel: GuestBlastChannel) => void;
  onCloseCompose: () => void;
  onSend: (payload: BlastSendPayload) => void;
}) {
  const { t } = useI18n();
  const [message, setMessage] = useState("");
  const [variant2, setVariant2] = useState("");
  const [variant3, setVariant3] = useState("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");

  useEffect(() => {
    setMessage("");
    setVariant2("");
    setVariant3("");
    setTitle("");
    setUrl("");
  }, [composeChannel]);

  const composeReachable = composeChannel
    ? preview?.channels[composeChannel]?.reachable ?? 0
    : 0;

  return (
    <>
      <Dialog open={pickerOpen} onOpenChange={(open) => !open && onClosePicker()}>
        <DialogContent className="sm:max-w-lg" showCloseButton>
          <DialogHeader>
            <DialogTitle>{t("loyalty.blastPickerTitle")}</DialogTitle>
            <DialogDescription>
              {t("loyalty.blastPickerHint", { count: String(selectedCount) })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            {previewLoading ? (
              <p className="text-sm text-muted-foreground">{t("loyalty.loading")}</p>
            ) : null}
            {previewError ? (
              <Alert variant="destructive">
                <AlertDescription>{previewError}</AlertDescription>
              </Alert>
            ) : null}
            {CHANNELS.map((channel) => {
              const info = preview?.channels[channel];
              const reachable = info?.reachable ?? 0;
              const ready = info?.restaurantReady ?? false;
              const disabled = !ready || reachable === 0;
              return (
                <Button
                  key={channel}
                  type="button"
                  variant="outline"
                  disabled={disabled || previewLoading}
                  onClick={() => onPickChannel(channel)}
                  className="h-auto w-full flex-col items-start gap-1 px-4 py-3 text-left whitespace-normal"
                >
                  <span className="text-sm font-medium">
                    {t(channelTitleKey(channel))}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("loyalty.blastReachable", {
                      reachable: String(reachable),
                      selected: String(selectedCount),
                    })}
                  </span>
                  {!ready ? (
                    <span className="text-xs text-amber-800 dark:text-amber-200">
                      {t("loyalty.blastChannelNotReady")}
                    </span>
                  ) : null}
                </Button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={composeChannel != null}
        onOpenChange={(open) => !open && onCloseCompose()}
      >
        <DialogContent className="sm:max-w-lg" showCloseButton>
          <DialogHeader>
            <DialogTitle>
              {composeChannel ? t(channelTitleKey(composeChannel)) : ""}
            </DialogTitle>
            <DialogDescription>
              {composeChannel === "whatsapp"
                ? t("loyalty.whatsappComposeHint", {
                    count: String(composeReachable),
                  })
                : t("loyalty.blastComposeHint", {
                    count: String(composeReachable),
                  })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {composeChannel === "webpush" ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="blast-webpush-title">{t("loyalty.webpushTitle")}</Label>
                  <Input
                    id="blast-webpush-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={120}
                    placeholder={t("loyalty.webpushTitlePlaceholder")}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="blast-webpush-body">{t("loyalty.webpushBody")}</Label>
                  <Textarea
                    id="blast-webpush-body"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={4}
                    maxLength={4096}
                    placeholder={t("loyalty.webpushBodyPlaceholder")}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="blast-webpush-url">{t("loyalty.webpushUrl")}</Label>
                  <Input
                    id="blast-webpush-url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="/"
                  />
                </div>
              </>
            ) : composeChannel ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="blast-message">
                    {composeChannel === "wallet"
                      ? t("loyalty.walletMessage")
                      : t("loyalty.whatsappMessage")}
                  </Label>
                  <Textarea
                    id="blast-message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={4}
                    maxLength={composeChannel === "wallet" ? 256 : 4096}
                    placeholder={
                      composeChannel === "telegram"
                        ? t("loyalty.telegramMessagePlaceholder")
                        : composeChannel === "wallet"
                          ? t("loyalty.walletMessagePlaceholder")
                          : t("loyalty.whatsappMessagePlaceholder")
                    }
                  />
                </div>
                {composeChannel === "whatsapp" ? (
                  <>
                    <p className="text-xs text-muted-foreground">
                      {t("loyalty.blastPlaceholdersHint")}
                    </p>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="blast-variant-2">
                        {t("loyalty.blastVariantLabel", { n: "2" })}
                      </Label>
                      <Textarea
                        id="blast-variant-2"
                        value={variant2}
                        onChange={(e) => setVariant2(e.target.value)}
                        rows={3}
                        maxLength={4096}
                        placeholder={t("loyalty.blastVariantPlaceholder")}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="blast-variant-3">
                        {t("loyalty.blastVariantLabel", { n: "3" })}
                      </Label>
                      <Textarea
                        id="blast-variant-3"
                        value={variant3}
                        onChange={(e) => setVariant3(e.target.value)}
                        rows={3}
                        maxLength={4096}
                        placeholder={t("loyalty.blastVariantPlaceholder")}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t("loyalty.blastEta", {
                        minutes: String(estimateMinutes(composeReachable)),
                        count: String(composeReachable),
                      })}
                    </p>
                  </>
                ) : null}
              </>
            ) : null}

            {sendError ? (
              <Alert variant="destructive">
                <AlertDescription>{sendError}</AlertDescription>
              </Alert>
            ) : null}
            {sendResult ? (
              <Alert>
                <AlertDescription>
                  {sendResult.campaignId && sendResult.status === "sending"
                    ? t("loyalty.blastQueued", {
                        targeted: String(sendResult.targeted),
                      })
                    : t("loyalty.whatsappSendResult", {
                        targeted: String(sendResult.targeted),
                        succeeded: String(sendResult.succeeded),
                        failed: String(sendResult.failed),
                      })}
                </AlertDescription>
              </Alert>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCloseCompose}>
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={sending || composeReachable === 0 || !composeChannel}
              onClick={() => {
                if (!composeChannel) return;
                const variants =
                  composeChannel === "whatsapp"
                    ? [variant2, variant3].map((v) => v.trim()).filter(Boolean)
                    : undefined;
                onSend({
                  channel: composeChannel,
                  message,
                  ...(variants && variants.length > 0 ? { variants } : {}),
                  ...(composeChannel === "webpush" ? { title, url } : {}),
                });
              }}
            >
              {sending ? t("loyalty.blastSending") : t("loyalty.blastSend")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
