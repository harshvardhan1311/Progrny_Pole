"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, Droplets, Globe, LayoutGrid, Leaf, ShieldCheck, Sun } from "lucide-react";
import { DEFAULT_LANG, isLang, LANGS, t, type Lang } from "@/lib/i18n";
import { useField } from "@/lib/useField";
import { fmtNum } from "@/lib/format";
import { cx } from "@/components/ui";
import { ActionButton, EmptyState, FOCUS, Note, Sheet, Skeleton, Tag } from "./farmer/ui";
import {
  TABS,
  cropName,
  fmtAgo,
  poleForPlot,
  tabLabel,
  type Tab,
} from "./farmer/model";
import { TodayView } from "./farmer/TodayView";
import { WaterView } from "./farmer/WaterView";
import { CropView } from "./farmer/CropView";
import { GuardView } from "./farmer/GuardView";
import { MoreView } from "./farmer/MoreView";
import { selectedPlotId } from "./farmer/messages";

const LANG_KEY = "bhumesh.lang";
const PLOT_KEY = "bhumesh.plotId";

const TAB_ICONS = {
  today: Sun,
  water: Droplets,
  crop: Leaf,
  guard: ShieldCheck,
  more: LayoutGrid,
} as const;

export function FarmerApp() {
  const { snapshot, connected, error, refresh } = useField();
  const [lang, setLang] = useState<Lang>(DEFAULT_LANG);
  const [tab, setTab] = useState<Tab>("today");
  const [pendingService, setPendingService] = useState<"schemes" | "market" | "ledger" | null>(null);
  const [plotId, setPlotId] = useState<string | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [fieldOpen, setFieldOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [clock, setClock] = useState(0);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(LANG_KEY);
      if (isLang(stored)) setLang(stored);
      const storedPlot = window.localStorage.getItem(PLOT_KEY);
      if (storedPlot) setPlotId(storedPlot);
    } catch {
      // Storage may be blocked; default language still works.
    }
    setStorageReady(true);
  }, []);

  useEffect(() => {
    setClock(Date.now());
    const id = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!snapshot || !storageReady) return;
    setPlotId((current) => selectedPlotId(current, snapshot.plots));
  }, [snapshot, storageReady]);

  useEffect(() => {
    if (!storageReady || !snapshot || !plotId || !snapshot.plots.some((plot) => plot.id === plotId)) return;
    try {
      window.localStorage.setItem(PLOT_KEY, plotId);
    } catch {
      // Field selection remains active in memory.
    }
  }, [plotId, snapshot, storageReady]);

  const chooseLang = useCallback((next: Lang) => {
    setLang(next);
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      // Best-effort storage write.
    }
    setLangOpen(false);
  }, []);

  const navigateTab = useCallback((next: Tab) => {
    if (next !== "more") setPendingService(null);
    setTab(next);
  }, []);

  const openService = useCallback((service: "schemes" | "market" | "ledger") => {
    setPendingService(service);
    setTab("more");
  }, []);

  if (!snapshot) {
    return (
      <div className="farmer-shell" lang={lang}>
        <div className="mx-auto w-full max-w-[840px] px-4 py-6">
          <h1 className="text-[20px] font-semibold leading-7 text-farmer-ink">{t(lang, "app.name")}</h1>
          <div className="mt-4">
            {error ? (
              <div className="farmer-card p-4">
                <h2 className="text-[20px] font-semibold leading-7 text-farmer-ink">
                  {t(lang, "shell.errorTitle")}
                </h2>
                <p className="mt-1 text-[14px] leading-[22px] text-farmer-ink-soft">
                  {t(lang, "shell.errorBody")}
                </p>
                <div className="mt-3">
                  <ActionButton onClick={refresh}>{t(lang, "action.retry")}</ActionButton>
                </div>
              </div>
            ) : (
              <>
                <Skeleton label={t(lang, "shell.loading")} />
                <Note className="mt-2">{t(lang, "shell.loadingHint")}</Note>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (snapshot.plots.length === 0) {
    return (
      <div className="farmer-shell" lang={lang}>
        <div className="mx-auto w-full max-w-[840px] px-4 py-6">
          <h1 className="text-[20px] font-semibold leading-7 text-farmer-ink">{t(lang, "app.name")}</h1>
          <div className="mt-4">
            <EmptyState title={t(lang, "shell.emptyTitle")}>
              {t(lang, "shell.emptyBody")}
            </EmptyState>
            <div className="mt-3">
              <ActionButton onClick={refresh}>{t(lang, "action.retry")}</ActionButton>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const plot = snapshot.plots.find((entry) => entry.id === plotId) ?? snapshot.plots[0] ?? null;
  if (!plot) return null;

  const pole = poleForPlot(plot, snapshot.poles);
  const reference = clock || snapshot.now;
  const ago = fmtAgo(lang, reference, snapshot.now);
  const native = LANGS.find((entry) => entry.id === lang)?.native ?? lang;

  const common = {
    lang,
    plot,
    pole,
    snapshot,
    online: connected,
    onNavigate: navigateTab,
    onOpenLanguage: () => setLangOpen(true),
    onOpenService: openService,
  };

  const content =
    tab === "today" ? (
      <TodayView {...common} />
    ) : tab === "water" ? (
      <WaterView {...common} />
    ) : tab === "crop" ? (
      <CropView {...common} />
    ) : tab === "guard" ? (
      <GuardView {...common} />
    ) : (
      <MoreView {...common} initialService={pendingService} />
    );

  return (
    <div className="farmer-shell" lang={lang}>
      <a
        href="#farmer-main"
        className={cx(
          FOCUS,
          "sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-farmer-surface focus:px-3 focus:py-2 focus:text-[16px] focus:text-farmer-ink",
        )}
      >
        {t(lang, "shell.skip")}
      </a>

      <div className="farmer-workspace mx-auto flex w-full max-w-[1280px] flex-col">
        <aside className="farmer-side-nav">
          <div className="flex items-center gap-2.5 border-b border-farmer-divider/80 pb-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-farmer-action text-white">
              <Leaf size={17} />
            </div>
            <div className="min-w-0">
              <p className="farmer-brand text-[18px] leading-tight text-farmer-ink">
                {t(lang, "app.name")}
              </p>
              <p className="truncate text-[12px] text-farmer-ink-soft">
                {plot.village}
              </p>
            </div>
          </div>

          <nav aria-label={t(lang, "shell.nav")} className="flex flex-col gap-1">
            {TABS.map((item) => {
              const selected = item === tab;
              const Icon = TAB_ICONS[item];
              return (
                <button
                  key={item}
                  type="button"
                  aria-current={selected ? "page" : undefined}
                  onClick={() => navigateTab(item)}
                  className={cx(
                    FOCUS,
                    "flex min-h-11 items-center gap-2.5 rounded-xl border px-3 text-left text-[15px] transition-colors",
                    selected
                      ? "border-farmer-action bg-farmer-positive font-semibold text-farmer-action"
                      : "border-transparent text-farmer-ink-soft hover:bg-farmer-canvas hover:text-farmer-ink",
                  )}
                >
                  <Icon size={17} strokeWidth={selected ? 2.1 : 1.8} />
                  <span>{tabLabel(lang, item)}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-auto space-y-2 border-t border-farmer-divider/80 pt-3 text-[12px] text-farmer-ink-soft">
            <p className="flex items-center gap-1.5">
              <span
                className={cx("h-2 w-2 rounded-full", connected ? "bg-farmer-action live-dot" : "bg-farmer-danger")}
                aria-hidden
              />
              <span>{connected ? t(lang, "shell.connected") : t(lang, "shell.offline", { ago })}</span>
            </p>
            <p>{t(lang, "shell.updated", { ago })}</p>
            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
              <Link href="/" className={cx(FOCUS, "text-farmer-action hover:underline")}>
                {t(lang, "nav.dashboard")}
              </Link>
              <Link href="/sim" className={cx(FOCUS, "text-farmer-action hover:underline")}>
                {t(lang, "nav.twin")}
              </Link>
              <Link href="/expert" className={cx(FOCUS, "text-farmer-action hover:underline")}>
                {t(lang, "nav.expert")}
              </Link>
              <Link href="/demo" className={cx(FOCUS, "text-farmer-action hover:underline")}>
                {t(lang, "nav.presenter")}
              </Link>
            </div>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="border-b border-farmer-divider bg-white text-farmer-ink">
            <div className="mx-auto flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5 lg:px-6">
              <div className="flex min-w-0 items-center gap-2.5">
                <h1 className="farmer-brand text-[20px] leading-tight text-farmer-ink">
                  {t(lang, "app.name")}
                </h1>
                <span className="hidden items-center gap-1.5 text-[13px] font-medium text-farmer-ink-soft lg:inline-flex">
                  <span
                    className={cx("h-2 w-2 rounded-full", connected ? "bg-farmer-action live-dot" : "bg-farmer-danger")}
                    aria-hidden
                  />
                  {connected ? t(lang, "shell.connected") : t(lang, "shell.offline", { ago })}
                </span>
                <Tag tone="emulated" className="hidden sm:inline-flex">
                  {t(lang, "shell.fieldData")}
                </Tag>
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {/* Language opener stays FIRST button[aria-haspopup="dialog"] in header */}
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setLangOpen(true)}
                  className={cx(
                    FOCUS,
                    "inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-farmer-divider bg-farmer-canvas px-3 text-[14px] font-medium text-farmer-ink hover:bg-farmer-surface-2",
                  )}
                >
                  <Globe size={15} className="text-farmer-ink-soft" aria-hidden />
                  <span>{native}</span>
                </button>

                {/* Field selector stays SECOND button[aria-haspopup="dialog"] in header */}
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setFieldOpen(true)}
                  className={cx(
                    FOCUS,
                    "inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-xl border border-farmer-action/30 bg-farmer-positive/70 px-3 text-left text-[14px] font-semibold text-farmer-ink hover:bg-farmer-positive",
                  )}
                >
                  <span className="min-w-0 truncate">
                    {plot.farmer} · {plot.name.split(" · ")[0]} ({cropName(lang, plot.crop)})
                  </span>
                  <ChevronDown size={15} className="shrink-0 text-farmer-action" aria-hidden />
                </button>
              </div>
            </div>
          </header>

          <main id="farmer-main" className="farmer-main px-3 pt-4 sm:px-5 lg:px-6">
            <div className="mx-auto w-full max-w-[900px]">
              <div className="farmer-mobile-title mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[20px] font-semibold leading-7 text-farmer-ink">
                  {tabLabel(lang, tab)}
                </h2>
                <Tag tone="emulated">{t(lang, "shell.fieldData")}</Tag>
              </div>
              {content}
            </div>
          </main>
        </div>
      </div>

      <nav
        className="farmer-bottom-nav sticky bottom-0 z-40"
        aria-label={t(lang, "shell.nav")}
      >
        <ul className="mx-auto flex max-w-[640px]">
          {TABS.map((item) => {
            const selected = item === tab;
            const Icon = TAB_ICONS[item];
            return (
              <li key={item} className="flex-1">
                <button
                  type="button"
                  aria-current={selected ? "page" : undefined}
                  onClick={() => navigateTab(item)}
                  className={cx(
                    FOCUS,
                    "flex min-h-14 w-full flex-col items-center justify-center gap-1 border-t-2 px-1 text-[12px] leading-4",
                    selected
                      ? "border-farmer-action font-semibold text-farmer-action"
                      : "border-transparent text-farmer-ink-soft",
                  )}
                >
                  <span
                    className={cx(
                      "flex h-7 w-10 items-center justify-center rounded-full transition-colors",
                      selected ? "bg-farmer-positive" : "bg-transparent",
                    )}
                  >
                    <Icon aria-hidden size={19} strokeWidth={1.9} />
                  </span>
                  {tabLabel(lang, item)}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <Sheet
        open={fieldOpen}
        title={t(lang, "field.sheetTitle")}
        closeLabel={t(lang, "action.close")}
        onClose={() => setFieldOpen(false)}
      >
        <p className="text-[14px] leading-[22px] text-farmer-ink-soft">{t(lang, "field.sheetHint")}</p>
        <ul className="mt-3 space-y-2">
          {snapshot.plots.map((entry) => {
            const selected = entry.id === plot.id;
            const entryPole = poleForPlot(entry, snapshot.poles);
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setPlotId(entry.id);
                    setFieldOpen(false);
                  }}
                  className={cx(
                    FOCUS,
                    "w-full rounded-[10px] border px-3 py-2.5 text-left",
                    selected
                      ? "border-farmer-action bg-farmer-positive"
                      : "border-farmer-divider bg-farmer-surface hover:bg-farmer-canvas",
                  )}
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[16px] font-medium leading-6 text-farmer-ink">
                      {entry.farmer}
                    </span>
                    {selected && <Tag tone="positive">{t(lang, "state.active")}</Tag>}
                  </span>
                  <span className="mt-0.5 block text-[14px] leading-[22px] text-farmer-ink-soft">
                    {entry.name.split(" · ")[0]} · {cropName(lang, entry.crop)} ·{" "}
                    {t(lang, "field.area", { area: fmtNum(entry.areaHa, 2) })}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-[18px] text-farmer-ink-soft">
                    {t(lang, "field.sourceTwin")}
                  </span>
                  {entryPole && (
                    <span className="mt-0.5 block text-[12px] leading-[18px] text-farmer-ink-soft">
                      {t(lang, "field.poleNode", {
                        pole: entryPole.id.replace(/[^0-9]/g, ""),
                        node: entryPole.nodeId,
                      })}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>

      <Sheet
        open={langOpen}
        title={t(lang, "lang.sheetTitle")}
        closeLabel={t(lang, "action.close")}
        onClose={() => setLangOpen(false)}
      >
        <p className="text-[14px] leading-[22px] text-farmer-ink-soft">{t(lang, "lang.sheetHint")}</p>
        <ul className="mt-3 space-y-2">
          {LANGS.map((entry) => {
            const selected = entry.id === lang;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => chooseLang(entry.id)}
                  className={cx(
                    FOCUS,
                    "flex min-h-12 w-full items-center justify-between gap-3 rounded-[10px] border px-3 text-left",
                    selected
                      ? "border-farmer-action bg-farmer-positive"
                      : "border-farmer-divider bg-farmer-surface hover:bg-farmer-canvas",
                  )}
                >
                  <span className="text-[16px] font-medium leading-6 text-farmer-ink">
                    {entry.native}
                  </span>
                  {selected && <Tag tone="positive">{t(lang, "state.active")}</Tag>}
                </button>
              </li>
            );
          })}
        </ul>
        <Note className="mt-3">{t(lang, "lang.dogriSpeech")}</Note>
      </Sheet>
    </div>
  );
}
