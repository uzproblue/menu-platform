"use client";

import { Suspense } from "react";
import { AppSidebarNav } from "./app-sidebar-nav";
import { useI18n } from "./i18n-provider";

export function AppSidebar() {
  const { t } = useI18n();
  return (
    <aside className="hidden h-full min-h-0 w-60 shrink-0 flex-col p-4 lg:flex lg:w-64 lg:p-5 [@media(max-height:760px)]:p-3">
      <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-foreground/10 bg-background/60 shadow-lg shadow-foreground/5 ring-1 ring-foreground/5 backdrop-blur-md">
        <div className="shrink-0 border-b border-foreground/10 px-4 py-4 [@media(max-height:760px)]:py-2.5">
          <p className="text-xs font-medium uppercase tracking-widest text-foreground/50">
            {t("common.navigation")}
          </p>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <Suspense fallback={null}>
            <AppSidebarNav />
          </Suspense>
        </div>
      </div>
    </aside>
  );
}
