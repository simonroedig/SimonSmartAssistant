"use client";

import { Ban, BriefcaseBusiness, ChevronLeft, ChevronRight, Globe, LayoutGrid, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AppLink } from "@/components/shell/app-link";
import { FILL_BODY, FillPage, PageBody, PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAppsPage } from "@/data/apps-page";
import { useBlockedApps } from "@/data/blocked-apps";
import { useDevicePrefs } from "@/hooks/use-device-prefs";
import { useLongPress } from "@/hooks/use-long-press";
import { useSwipe } from "@/hooks/use-swipe";
import { pushInPage } from "@/lib/history";
import { type LauncherApp, launcher, refreshRecent, useIsLauncher, useLauncherState } from "@/lib/launcher";
import { aiPackage, workGrid, workPackages } from "@/lib/apps-page";
import { FIELD_FOCUS } from "@/lib/tones";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { FIELD_BUTTON } from "@/components/ui/input";

function AppTile({
  app,
  onOpen,
  blocked,
  compact,
  className,
}: {
  app: LauncherApp;
  onOpen: () => void;
  /** In Settings → Blocked apps: shown greyed out and not opened from here. */
  blocked?: boolean;
  /** Smaller, one line of name (the strip of apps used last). */
  compact?: boolean;
  className?: string;
}) {
  // Press and hold: the system's app info (to uninstall, permissions, …).
  const longPress = useLongPress(() => void launcher.showInfo(app), 550);
  return (
    <li className={className}>
      <button
        type="button"
        {...longPress.props}
        aria-label={blocked ? `${app.label} (blocked)` : undefined}
        // Keeps the search field focused: otherwise the first tap only closes the keyboard
        // (the results move with it) and a second tap is needed.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (longPress.wasLongPress()) return;
          if (blocked) {
            toast(`${app.label} is blocked`);
            return;
          }
          onOpen();
          void launcher.open(app);
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={cn(
          "flex w-full flex-col items-center gap-1.5 rounded-2xl px-1 py-2 transition-transform select-none [-webkit-touch-callout:none] active:scale-95",
          compact && "gap-1 py-1.5",
        )}
      >
        <span className="relative">
          {app.icon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={app.icon}
              alt=""
              className={cn(compact ? "size-11" : "size-14", blocked && "opacity-40 grayscale")}
              draggable={false}
            />
          ) : (
            // A shortcut without a picture: its first letter.
            <span
              className={cn(
                "grid place-items-center rounded-full bg-surface-sunken text-lg font-semibold text-muted",
                compact ? "size-11" : "size-14",
              )}
            >
              {app.label.slice(0, 1).toUpperCase()}
            </span>
          )}
          {blocked && (
            <span className="absolute -right-0.5 -bottom-0.5 grid size-5 place-items-center rounded-full bg-surface-strong text-danger shadow-(--shadow-card)">
              <Ban className="size-3.5" strokeWidth={2.5} />
            </span>
          )}
        </span>
        <span
          className={cn(
            "w-full text-center text-[0.72rem] leading-tight font-medium",
            compact ? "truncate text-[0.68rem]" : "line-clamp-2",
            blocked && "text-faint",
          )}
        >
          {app.label}
        </span>
      </button>
    </li>
  );
}

/**
 * The apps used last, in a tray right above the search (when switched on in
 * Settings, always there): the newest on the right, older ones further
 * left. Tapping one brings it back as you left it. (Previews and closing apps stay
 * with the system's own recents screen – a launcher can't close other apps.)
 */
function RecentTray({ apps, open, onOpen }: { apps: LauncherApp[]; open: boolean; onOpen: () => void }) {
  const { recent } = useLauncherState();
  const list = useRef<HTMLUListElement>(null);

  // Back at the newest whenever the list is asked again (opening it, coming back
  // from an app): scrolled-to older apps don't stay in the way. (Its start is on the right.)
  useEffect(() => {
    if (open) list.current?.scrollTo({ left: 0 });
  }, [open, recent]);

  // Asked when it opens and whenever the launcher comes back – an app has just been used.
  useEffect(() => {
    if (!open) return;
    void refreshRecent();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshRecent();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [open]);

  const shown = useMemo(() => {
    const byPackage = new Map<string, LauncherApp>();
    for (const app of apps) if (!byPackage.has(app.package)) byPackage.set(app.package, app);
    return (recent?.packages ?? []).flatMap((name) => byPackage.get(name) ?? []);
  }, [apps, recent]);

  return (
    <Fold open={open}>
      {/* Swiping sideways scrolls the tray instead of switching the section. */}
      <section aria-label="Recent apps" data-swipe className="mb-2 rounded-2xl well">
        {recent === null ? (
          <div className="flex h-[4.75rem] flex-row-reverse gap-1 overflow-hidden p-1.5">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} className="flex w-[4.25rem] shrink-0 flex-col items-center gap-1 py-1.5">
                <span className="skeleton size-11 rounded-2xl" />
                <span className="skeleton h-2 w-10" />
              </span>
            ))}
          </div>
        ) : !recent.allowed ? (
          <div className="flex items-center gap-3 py-2.5 pr-2.5 pl-3.5">
            <p className="min-w-0 flex-1 text-sm leading-snug text-muted">
              To see the apps you used last, allow usage access for Smart Assistant.
            </p>
            <Button size="sm" onClick={() => void launcher.allowUsageAccess()}>
              Allow
            </Button>
          </div>
        ) : shown.length === 0 ? (
          <p className="px-3 py-5 text-center text-sm text-muted">The apps you open show up here.</p>
        ) : (
          <ul
            ref={list}
            aria-label="Recent apps"
            // Fades out on the left: older apps are further that way.
            className="flex [scrollbar-width:none] flex-row-reverse gap-1 overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_right,transparent,black_1.5rem)] p-1.5"
          >
            {shown.map((app) => (
              <AppTile key={app.id} app={app} onOpen={onOpen} compact className="w-[4.25rem] shrink-0" />
            ))}
          </ul>
        )}
      </section>
    </Fold>
  );
}

/** Folds open upwards out of the search bar; closed it takes no room and no taps. */
function Fold({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity,visibility] duration-200 ease-out",
        open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/** The icon's own colour (its average), to tint the AI's tile with – null until known. */
function useIconTint(src: string | undefined): { color: string; light: boolean } | null {
  const [tint, setTint] = useState<{ src: string; color: string; light: boolean } | null>(null);
  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 16;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 16, 16);
      const data = ctx.getImageData(0, 0, 16, 16).data;
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let i = 0; i < data.length; i += 4) {
        // Only what's visible, and not near-white or near-black (the glyph, the edge).
        const [pr, pg, pb, pa] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
        const max = Math.max(pr, pg, pb);
        const min = Math.min(pr, pg, pb);
        if (pa < 200 || max - min < 24) continue;
        r += pr;
        g += pg;
        b += pb;
        n++;
      }
      if (n === 0) return;
      [r, g, b] = [r / n, g / n, b / n].map(Math.round);
      // Light text on darker colours (Claude's orange), dark text on light ones.
      const light = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.65;
      setTint({ src, color: `rgb(${r} ${g} ${b})`, light });
    };
    img.src = src;
  }, [src]);
  return tint && tint.src === src ? { color: tint.color, light: tint.light } : null;
}

/**
 * By the thumb, above the recent apps (Settings → Apps page): the main AI as a big tile –
 * all in its icon's colour, like a widget (not a highlight: no frame) – and the apps for work beside it, all in view: up to four in
 * a row, more in two rows (or one row to scroll through).
 */
function PinnedApps({ apps, onOpen }: { apps: LauncherApp[]; onOpen: () => void }) {
  const { prefs } = useAppsPage();
  const byPackage = useMemo(() => {
    const map = new Map<string, LauncherApp>();
    for (const app of apps) if (!app.shortcut && !map.has(app.package)) map.set(app.package, app);
    return map;
  }, [apps]);
  const installed = useMemo(() => new Set(byPackage.keys()), [byPackage]);
  const aiId = prefs.showAi ? aiPackage(prefs, installed) : null;
  const ai = aiId ? byPackage.get(aiId) : undefined;
  const work = prefs.showWork ? workPackages(prefs, installed).flatMap((p) => byPackage.get(p) ?? []) : [];
  const tint = useIconTint(ai?.icon);
  const longPress = useLongPress(() => ai && void launcher.showInfo(ai), 550);
  if (!ai && work.length === 0) return null;

  const grid = workGrid(work.length, prefs.workLayout);
  const tall = grid.rows === 2;
  const aiTile = ai && (
    <button
      type="button"
      {...longPress.props}
      aria-label={`${ai.label}, main AI`}
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (longPress.wasLongPress()) return;
        onOpen();
        void launcher.open(ai);
      }}
      style={tint ? { background: tint.color, color: tint.light ? "#fff" : "#111" } : undefined}
      className={cn(
        "flex shrink-0 items-center rounded-2xl transition-transform select-none [-webkit-touch-callout:none] active:scale-95",
        !tint && "well",
        work.length === 0
          ? "h-16 w-full gap-3 px-3 text-left"
          : cn("w-[5.5rem] flex-col justify-center", tall ? "gap-1.5 px-2 py-2" : "gap-1 px-1 py-1.5"),
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={ai.icon} alt="" draggable={false} className={cn("shrink-0", tall ? "size-14" : "size-11")} />
      <span className={cn("min-w-0", work.length > 0 && "w-full text-center")}>
        <span className={cn("block truncate font-semibold", tall || work.length === 0 ? "text-sm" : "text-[0.72rem]")}>
          {ai.label}
        </span>
        {(tall || work.length === 0) && (
          <span className={cn("block truncate text-[0.7rem]", tint ? "opacity-80" : "text-muted")}>Ask anything</span>
        )}
      </span>
    </button>
  );

  return (
    <div className="mb-2 flex gap-2">
      {aiTile}
      {work.length > 0 && (
        <ul
          aria-label="Work apps"
          data-swipe
          className={cn(
            "grid min-w-0 flex-1 content-center gap-y-1 rounded-2xl p-1 well",
            grid.scrolls &&
              "[scrollbar-width:none] grid-flow-col overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_left,transparent,black_1.5rem)]",
          )}
          style={
            grid.scrolls
              ? { gridTemplateRows: `repeat(${grid.rows}, auto)`, gridAutoColumns: "25%" }
              : { gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))` }
          }
        >
          {work.map((app) => (
            <AppTile key={app.id} app={app} onOpen={onOpen} compact />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Next to the title: the work apps on or off in one tap – evenings and weekends without
 * work (the same as in Settings; the AI then takes the whole width).
 */
function WorkToggle({ apps }: { apps: LauncherApp[] }) {
  const { prefs, isLoading, save } = useAppsPage();
  const installed = useMemo(() => new Set(apps.filter((a) => !a.shortcut).map((a) => a.package)), [apps]);
  if (workPackages(prefs, installed).length === 0) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      <BriefcaseBusiness className="size-4" />
      <Switch
        checked={prefs.showWork}
        disabled={isLoading}
        onCheckedChange={(showWork) => save({ showWork })}
        label="Work apps"
      />
    </label>
  );
}

/** Done with the search (an app or the browser opens): the keyboard goes away. */
function closeKeyboard() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

/**
 * The phone's apps, inside the launcher app: a search that finds them (by the thumb), all apps
 * A–Z a level deeper (looked through rarely – typing is quicker), and a search that
 * filters them and searches the web in the default browser. Home in the tab bar switches
 * between the home screen and this page.
 */
export function AppsView() {
  const isLauncher = useIsLauncher();
  const { apps, features } = useLauncherState();
  const [query, setQuery] = useState("");
  const [device] = useDevicePrefs();
  // Optional (Settings), and only with a launcher version that can.
  const hasRecent = device.recentApps && features.includes("recent");
  const scroller = useRef<HTMLDivElement>(null);
  // Blocked in Settings (kept in the account): greyed out and not opened from here.
  const { data: blockedRows } = useBlockedApps(isLauncher);
  const blocked = useMemo(() => new Set((blockedRows ?? []).map((b) => b.package)), [blockedRows]);

  const term = query.trim().toLowerCase();
  // Searching: names that start with the text first.
  const shown = useMemo(() => {
    const all = (apps ?? []).filter((app) => !term || app.label.toLowerCase().includes(term));
    if (!term) return all;
    const starts = (app: LauncherApp) => (app.label.toLowerCase().startsWith(term) ? 0 : 1);
    return [...all].sort((a, b) => starts(a) - starts(b));
  }, [apps, term]);

  // The best matches sit at the bottom right, by the thumb – scroll down to them.
  useEffect(() => {
    if (term && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [term, shown.length]);

  // All apps A–Z: a level deeper, with its own history entry – back, the back gesture or a
  // swipe to the right return.
  const [allOpen, setAllOpen] = useState(false);
  useEffect(() => {
    const onPop = () => setAllOpen(!!window.history.state?.appsAll);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const openAll = () => {
    pushInPage({ appsAll: true });
    setAllOpen(true);
    if (scroller.current) scroller.current.scrollTop = 0;
  };
  const closeAll = () => {
    if (window.history.state?.appsAll) window.history.back();
    else setAllOpen(false);
  };
  const swipe = useSwipe((direction) => {
    if (direction === -1) closeAll();
  }, allOpen && !term);

  if (!isLauncher) {
    return (
      <>
        <PageHeader title="Apps" />
        <PageBody>
          <Card className="mx-auto max-w-xl items-center gap-3 p-6 text-center">
            <LayoutGrid className="size-8 text-faint" />
            <p className="text-sm text-muted">
              Your phone&apos;s apps show up here in the Android launcher app. Get it in{" "}
              <AppLink href="/settings" className="font-semibold text-accent">
                Settings
              </AppLink>
              .
            </p>
          </Card>
        </PageBody>
      </>
    );
  }

  const searchWeb = () => {
    void launcher.search(query);
    setQuery("");
    closeKeyboard();
  };
  const opened = () => {
    setQuery("");
    closeKeyboard();
  };

  return (
    <FillPage>
      <PageHeader
        title="Apps"
        subtitle={apps ? `${apps.length} apps` : undefined}
        actions={apps && !allOpen && <WorkToggle apps={apps} />}
      />
      <PageBody className={FILL_BODY}>
        <div className="flex min-h-0 flex-1 flex-col">
          <div
            ref={scroller}
            className="-mx-4 flex min-h-0 flex-1 [touch-action:pan-y] flex-col overflow-y-auto overscroll-contain px-4 pb-3"
            {...swipe}
          >
            {apps === null ? null : shown.length === 0 ? (
              <p className="mt-auto py-8 text-center text-sm text-muted">No app called “{query.trim()}”.</p>
            ) : term ? (
              // Search results start at the bottom right, next to the thumb, and go up from there.
              <ul className="mt-auto flex flex-row-reverse flex-wrap-reverse gap-y-3" aria-label="Apps">
                {shown.map((app) => (
                  <AppTile
                    key={app.id}
                    app={app}
                    onOpen={opened}
                    blocked={blocked.has(app.package)}
                    className="w-1/4 px-1 sm:w-1/6"
                  />
                ))}
              </ul>
            ) : allOpen ? (
              <>
                {/* The arrow and the name together are the way back (one big target). */}
                <h2 className="mb-2 flex min-h-12 items-center">
                  <button
                    type="button"
                    aria-label="Back to apps"
                    title="Back to apps"
                    onClick={closeAll}
                    className="-ml-2 flex min-h-12 max-w-full items-center gap-2 rounded-2xl py-1.5 pr-3 pl-1 text-lg font-semibold transition-colors hover:bg-surface-hover active:bg-surface-hover"
                  >
                    <ChevronLeft className="size-6 shrink-0 text-muted" />
                    <span className="truncate">All apps A–Z</span>
                  </button>
                </h2>
                <ul className="grid grid-cols-4 gap-y-2 sm:grid-cols-6 lg:grid-cols-8" aria-label="Apps">
                  {shown.map((app) => (
                    <AppTile key={app.id} app={app} onOpen={opened} blocked={blocked.has(app.package)} />
                  ))}
                </ul>
              </>
            ) : (
              // Nothing up here: typing finds an app quicker than looking – the list is a level deeper.
              // While the keyboard is up (little room) it steps aside: `data-keyboard-hide`.
              <div data-keyboard-hide className="mt-auto flex flex-col items-center gap-2 pb-1 text-center">
                <p className="text-sm text-faint">Type to find an app</p>
                <button
                  type="button"
                  onClick={openAll}
                  className="flex min-h-11 items-center gap-1 rounded-full px-4 text-sm font-medium text-muted transition-colors well hover:text-fg"
                >
                  All apps A–Z <ChevronRight className="size-4" />
                </button>
              </div>
            )}
          </div>
          {/* Search at the bottom, near the thumb – apps first, Enter searches the web. */}
          <div className="rounded-(--radius-bar) p-2 bar">
            {apps && (
              <Fold open={!term && !allOpen}>
                <PinnedApps apps={apps} onOpen={opened} />
              </Fold>
            )}
            {hasRecent && apps && (
              <RecentTray
                apps={apps}
                // Out of the way while searching and in the list A–Z.
                open={!term && !allOpen}
                onOpen={opened}
              />
            )}
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                searchWeb();
              }}
              // A quiet frame while typing: searching belongs to no section. One field, the
              // browser button inside its right end – as on Home.
              className={cn("relative flex items-center", FIELD_FOCUS.quiet)}
            >
              <label className="relative flex min-w-0 flex-1 items-center">
                <Search className="pointer-events-none absolute left-4 size-[18px] text-faint" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search apps or web"
                  aria-label="Search apps or the web"
                  enterKeyHint="search"
                  autoComplete="off"
                  className="field h-12 w-full rounded-2xl pr-22 pl-11 text-[0.95rem] outline-none well placeholder:text-faint focus:border-(--field-focus)"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setQuery("")}
                    className="absolute right-12 grid size-9 place-items-center rounded-xl text-faint"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </label>
              <button
                type="submit"
                aria-label="Search the web"
                onMouseDown={(e) => e.preventDefault()}
                className={cn(
                  "ui-action grid place-items-center transition-colors",
                  FIELD_BUTTON,
                  query.trim() ? "bg-fg text-bg" : "bg-fg/10 text-fg",
                )}
              >
                <Globe className="size-5" />
              </button>
            </form>
          </div>
        </div>
      </PageBody>
    </FillPage>
  );
}
