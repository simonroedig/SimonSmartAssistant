"use client";

import { LayoutGrid, Plus, Search, X } from "lucide-react";
import { useState } from "react";
import { Row, Section } from "@/components/settings/section";
import { Segmented } from "@/components/ui/segmented";
import { SortableList } from "@/components/ui/sortable";
import { Switch } from "@/components/ui/switch";
import { useAppsPage } from "@/data/apps-page";
import { rankApps } from "@/lib/app-search";
import { aiPackage, MAX_WORK, workPackages } from "@/lib/apps-page";
import { installedApps, type LauncherApp, useIsLauncher, useLauncherState } from "@/lib/launcher";
import { FIELD_FOCUS } from "@/lib/tones";
import { cn } from "@/lib/utils";

/**
 * Settings, in the launcher app: what the Apps page keeps by the thumb – the main AI as a big
 * tile and the apps for work (ready with the common ones until chosen).
 */
export function AppsPageSection() {
  const isLauncher = useIsLauncher();
  const { apps: phoneApps } = useLauncherState();
  const { prefs, isLoading, save } = useAppsPage();
  if (!isLauncher) return null;

  const apps = installedApps(phoneApps) ?? [];
  const byPackage = new Map(apps.map((a) => [a.package, a]));
  const installed = new Set(byPackage.keys());
  const ai = aiPackage(prefs, installed);
  const work = workPackages(prefs, installed);

  return (
    <Section
      icon={<LayoutGrid />}
      title="Apps page"
      description="By the thumb, above the recent apps: your main AI as a big tile and your apps for work."
    >
      <div className={cn("flex flex-col gap-5", FIELD_FOCUS.quiet)}>
        <div>
          <Row label="Main AI" hint="A big tile next to the work apps">
            <Switch
              checked={prefs.showAi}
              disabled={isLoading}
              onCheckedChange={(showAi) => save({ showAi })}
              label="Show the main AI"
            />
          </Row>
          {prefs.showAi && (
            <AppPicker
              id="apps-page-ai"
              label="Main AI"
              apps={apps}
              picked={ai ? [ai] : []}
              byPackage={byPackage}
              placeholder={ai ? "Choose another app…" : "Choose an app…"}
              onAdd={(app) => save({ ai: app.package })}
              onRemove={null}
            />
          )}
        </div>
        <div>
          <Row label="Work apps" hint="Always in view, so mail and calendar aren't forgotten">
            <Switch
              checked={prefs.showWork}
              disabled={isLoading}
              onCheckedChange={(showWork) => save({ showWork })}
              label="Show the work apps"
            />
          </Row>
          {prefs.showWork && (
            <>
              <AppPicker
                id="apps-page-work"
                label="Work apps"
                apps={apps}
                picked={work}
                byPackage={byPackage}
                placeholder="Add an app…"
                onAdd={(app) => save({ work: [...work, app.package].slice(0, MAX_WORK) })}
                onRemove={(pkg) => save({ work: work.filter((p) => p !== pkg) })}
                onMove={(pkg, index) => {
                  const rest = work.filter((p) => p !== pkg);
                  save({ work: [...rest.slice(0, index), pkg, ...rest.slice(index)] });
                }}
              />
              <Row label="More than four" hint="Two rows, all in view – or one row to scroll through">
                <Segmented
                  size="sm"
                  label="More than four work apps"
                  value={prefs.workLayout}
                  onChange={(workLayout) => save({ workLayout })}
                  options={[
                    { value: "rows", label: "Two rows" },
                    { value: "row", label: "Scroll" },
                  ]}
                />
              </Row>
            </>
          )}
        </div>
      </div>
    </Section>
  );
}

/** The chosen apps as chips (tap: out again) and a search to add one. */
function AppPicker({
  id,
  label,
  apps,
  picked,
  byPackage,
  placeholder,
  onAdd,
  onRemove,
  onMove,
}: {
  id: string;
  label: string;
  apps: LauncherApp[];
  picked: string[];
  byPackage: Map<string, LauncherApp>;
  placeholder: string;
  onAdd: (app: LauncherApp) => void;
  /** null: one app, replaced by choosing another. */
  onRemove: ((pkg: string) => void) | null;
  /** Given: held and dragged into another order. */
  onMove?: (pkg: string, index: number) => void;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const pickedSet = new Set(picked);
  const matches = term
    ? rankApps(
        apps.filter((a) => !pickedSet.has(a.package)),
        term,
      ).slice(0, 30)
    : [];
  const chip = (pkg: string) => {
    const app = byPackage.get(pkg);
    const inner = (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {app?.icon && <img src={app.icon} alt="" className="size-6" draggable={false} />}
        <span className="max-w-40 truncate">{app?.label ?? pkg}</span>
      </>
    );
    return onRemove ? (
      <button
        type="button"
        onClick={() => onRemove(pkg)}
        aria-label={`Remove ${app?.label ?? pkg}`}
        className="flex h-9 touch-manipulation items-center gap-1.5 rounded-full pr-2.5 pl-1.5 text-sm font-medium select-none well [-webkit-touch-callout:none] hover:text-fg"
      >
        {inner}
        <X className="size-3.5 text-faint" />
      </button>
    ) : (
      <span className="flex h-9 items-center gap-1.5 rounded-full pr-3 pl-1.5 text-sm font-medium well">{inner}</span>
    );
  };
  return (
    <div className="mt-2">
      {picked.length > 0 &&
        (onMove ? (
          <>
            <div role="group" aria-label={label}>
              <SortableList
                items={picked.map((pkg) => ({ id: pkg }))}
                onMove={onMove}
                layout="grid"
                withHandle={false}
                className="mb-1 flex flex-wrap gap-1.5"
              >
                {({ id: pkg }) => chip(pkg)}
              </SortableList>
            </div>
            <p className="mb-2 text-xs text-faint">Hold and drag to change the order – tap to take one out.</p>
          </>
        ) : (
          <ul className="mb-2 flex flex-wrap gap-1.5" aria-label={label}>
            {picked.map((pkg) => (
              <li key={pkg}>{chip(pkg)}</li>
            ))}
          </ul>
        ))}
      <label className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3.5 size-[18px] text-faint" />
        <input
          id={id}
          aria-label={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          className="field h-11 w-full rounded-2xl pr-3 pl-11 text-[0.95rem] outline-none well placeholder:text-faint focus:border-(--field-focus)"
        />
      </label>
      {term && (
        <ul className="mt-2 flex max-h-60 flex-col gap-0.5 overflow-y-auto overscroll-contain" aria-label="Apps to add">
          {matches.length === 0 ? (
            <li className="px-1 py-2 text-sm text-muted">No app called “{query.trim()}”.</li>
          ) : (
            matches.map((app) => (
              <li key={app.package}>
                <button
                  type="button"
                  onClick={() => {
                    onAdd(app);
                    setQuery("");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left transition-colors hover:bg-surface-hover"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={app.icon} alt="" className="size-8 shrink-0" draggable={false} />
                  <span className="min-w-0 flex-1 truncate font-medium">{app.label}</span>
                  <Plus className="size-4 shrink-0 text-faint" />
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
