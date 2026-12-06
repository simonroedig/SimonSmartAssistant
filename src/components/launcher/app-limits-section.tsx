"use client";

import { AlertTriangle, Hourglass, Plus, Search, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Section } from "@/components/settings/section";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useAppLimits, useDeleteAppLimit, useSaveAppLimit } from "@/data/app-limits";
import { newId } from "@/data/core";
import {
  ACTION_LABEL,
  type AppLimit,
  appsLabel,
  DEFAULT_REPEAT,
  DEFAULT_STEPS,
  type LimitAction,
  type LimitApp,
  type LimitCounting,
  limitProblem,
  limitSummary,
  MAX_MINUTES,
  MAX_STEPS,
  MAX_WAIT,
  readLimit,
  sortSteps,
  VISIT_GAP_MINUTES,
} from "@/lib/app-limits";
import { rankApps } from "@/lib/app-search";
import { installedApps, type LauncherApp, launcher, useIsLauncher, useLauncherState } from "@/lib/launcher";
import { FIELD_FOCUS } from "@/lib/tones";
import { cn } from "@/lib/utils";

/**
 * Settings, in the launcher app: time limits for apps. Their time adds up – per day or per
 * visit – and after so many minutes comes a warning, a wait before going on, or the app
 * closes. Counted and enforced on the phone (with the accessibility service on).
 */
export function AppLimitsSection() {
  const isLauncher = useIsLauncher();
  const { features, filter, apps: phoneApps } = useLauncherState();
  const apps = installedApps(phoneApps);
  const { data } = useAppLimits(isLauncher);
  const save = useSaveAppLimit();
  const [editing, setEditing] = useState<{ limit: AppLimit; isNew: boolean } | null>(null);

  if (!isLauncher || !features.includes("applimits")) return null;

  const limits = (data ?? []).map(readLimit);
  const byPackage = new Map((apps ?? []).map((a) => [a.package, a]));

  return (
    <Section
      icon={<Hourglass />}
      title="Time limits"
      description="Time in the apps you pick adds up. After the minutes you set comes a warning, a wait before you can go on, or the app closes. Counted on the phone; nothing about your apps is sent anywhere."
    >
      {limits.length > 0 && (
        <ul className="flex flex-col pb-3" aria-label="Time limits">
          {limits.map((limit) => (
            <li
              key={limit.id}
              className="flex items-center gap-3 border-t border-line py-2 first:border-t-0 first:pt-0"
            >
              <button
                type="button"
                onClick={() => setEditing({ limit, isNew: false })}
                className={cn("flex min-w-0 flex-1 items-center gap-3 py-1 text-left", !limit.enabled && "opacity-55")}
              >
                <AppIcons apps={limit.apps} byPackage={byPackage} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{appsLabel(limit.apps)}</span>
                  <span className="block text-sm text-muted">{limitSummary(limit)}</span>
                </span>
              </button>
              <Switch
                checked={limit.enabled}
                label={`Time limit for ${appsLabel(limit.apps)}`}
                onCheckedChange={(enabled) => save.mutate({ ...limit, enabled })}
              />
            </li>
          ))}
        </ul>
      )}

      <Button
        variant="ghost"
        className={cn("w-full justify-start", limits.length > 0 && "border-t border-line")}
        onClick={() =>
          setEditing({
            isNew: true,
            limit: {
              id: newId(),
              apps: [],
              steps: DEFAULT_STEPS,
              counting: "day",
              repeatEvery: DEFAULT_REPEAT,
              enabled: true,
            },
          })
        }
      >
        <Plus /> Add a time limit
      </Button>

      {limits.length > 0 && filter && !filter.enabled && (
        <div className="mt-3.5 flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            Not counted yet: the phone needs the accessibility service (the same as for blocked apps) to see which app
            is open.
          </span>
          <Button variant="primary" size="sm" onClick={() => void launcher.openFilterSettings()}>
            Turn on
          </Button>
        </div>
      )}

      <LimitSheet editing={editing} onClose={() => setEditing(null)} />
    </Section>
  );
}

function AppIcons({ apps, byPackage }: { apps: LimitApp[]; byPackage: Map<string, LauncherApp> }) {
  const shown = apps.slice(0, 3);
  return (
    <span className="flex shrink-0 -space-x-2.5" aria-hidden>
      {shown.map((app) => {
        const icon = byPackage.get(app.package)?.icon;
        return icon ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={app.package} src={icon} alt="" className="size-8 rounded-lg" draggable={false} />
        ) : (
          <span key={app.package} className="grid size-8 place-items-center rounded-lg bg-surface-sunken">
            <Hourglass className="size-4 text-faint" />
          </span>
        );
      })}
    </span>
  );
}

type DraftStep = { key: string; after: string; action: LimitAction; wait: string };

const toInt = (text: string, min: number, max: number, fallback: number) => {
  const n = Number.parseInt(text, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** A limit: new, or to change. Closing in any way saves. */
function LimitSheet({
  editing,
  onClose,
}: {
  editing: { limit: AppLimit; isNew: boolean } | null;
  onClose: () => void;
}) {
  // A fresh form per opening, kept while the sheet animates out.
  const [shown, setShown] = useState({ editing, count: 0 });
  if (editing && editing !== shown.editing) setShown({ editing, count: shown.count + 1 });
  if (!shown.editing) return null;
  return <LimitForm key={shown.count} {...shown.editing} open={editing !== null} onClose={onClose} />;
}

function LimitForm({
  limit,
  isNew,
  open,
  onClose,
}: {
  limit: AppLimit;
  isNew: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const phoneApps = installedApps(useLauncherState().apps);
  const save = useSaveAppLimit();
  const remove = useDeleteAppLimit();
  const [apps, setApps] = useState(limit.apps);
  const [counting, setCounting] = useState<LimitCounting>(limit.counting);
  const [steps, setSteps] = useState<DraftStep[]>(() =>
    limit.steps.map((s) => ({ key: newId(), after: String(s.after), action: s.action, wait: String(s.wait ?? 5) })),
  );
  const [repeat, setRepeat] = useState(limit.repeatEvery !== null);
  const [repeatEvery, setRepeatEvery] = useState(String(limit.repeatEvery ?? DEFAULT_REPEAT));
  const [query, setQuery] = useState("");
  const [handled, setHandled] = useState(false);

  const byPackage = new Map((phoneApps ?? []).map((a) => [a.package, a]));
  const picked = new Set(apps.map((a) => a.package));
  const term = query.trim().toLowerCase();
  const matches = term
    ? rankApps(
        (phoneApps ?? []).filter((a) => !picked.has(a.package)),
        term,
      )
    : [];
  const lastAction = steps.at(-1)?.action;

  const result = (): AppLimit => ({
    ...limit,
    apps,
    counting,
    steps: sortSteps(
      steps.map((s) => {
        const after = toInt(s.after, 1, MAX_MINUTES, 20);
        return s.action === "wait"
          ? { after, action: "wait", wait: toInt(s.wait, 1, MAX_WAIT, 5) }
          : { after, action: s.action };
      }),
    ),
    repeatEvery: repeat && lastAction !== "close" ? toInt(repeatEvery, 1, MAX_MINUTES, DEFAULT_REPEAT) : null,
  });

  const close = () => {
    if (!open) return;
    if (!handled) {
      const next = result();
      const problem = limitProblem(next);
      if (problem) {
        // A new limit without apps is simply not made; a saved one stays as it was – and says so.
        if (!isNew || apps.length > 0) toast.warning(`${problem} – the time limit stays as it was.`);
      } else if (JSON.stringify(next) !== JSON.stringify(limit)) {
        save.mutate(next);
      }
    }
    onClose();
  };

  const patchStep = (key: string, patch: Partial<DraftStep>) =>
    setSteps((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title={isNew ? "New time limit" : "Time limit"}
      className={FIELD_FOCUS.quiet}
      footer={
        <>
          {!isNew && (
            <Button
              variant="danger"
              size="icon"
              aria-label="Delete this time limit"
              onClick={() => {
                setHandled(true);
                remove.mutate(limit.id);
                toast("Time limit deleted", { action: { label: "Undo", onClick: () => save.mutate(limit) } });
                onClose();
              }}
            >
              <Trash2 />
            </Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={close}>
            {isNew && apps.length === 0 ? "Cancel" : "Done"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div>
          <Label htmlFor="limit-search">Apps (their time adds up)</Label>
          {apps.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Apps in this limit">
              {apps.map((app) => {
                const icon = byPackage.get(app.package)?.icon;
                return (
                  <li key={app.package}>
                    <button
                      type="button"
                      onClick={() => setApps((list) => list.filter((a) => a.package !== app.package))}
                      aria-label={`Remove ${app.label || app.package}`}
                      className="flex h-9 items-center gap-1.5 rounded-full pr-2.5 pl-1.5 text-sm font-medium well hover:text-fg"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {icon && <img src={icon} alt="" className="size-6" draggable={false} />}
                      <span className="max-w-40 truncate">{app.label || app.package}</span>
                      <X className="size-3.5 text-faint" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <label className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3.5 size-[18px] text-faint" />
            <input
              id="limit-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Add an app…"
              autoComplete="off"
              className="field h-11 w-full rounded-2xl pr-3 pl-11 text-[0.95rem] outline-none well placeholder:text-faint focus:border-(--field-focus)"
            />
          </label>
          {term && (
            <ul
              className="mt-2 flex max-h-60 flex-col gap-0.5 overflow-y-auto overscroll-contain"
              aria-label="Apps to add"
            >
              {matches.length === 0 ? (
                <li className="px-1 py-2 text-sm text-muted">No app called “{query.trim()}”.</li>
              ) : (
                matches.map((app) => (
                  <li key={app.package}>
                    <button
                      type="button"
                      onClick={() => {
                        setApps((list) => [...list, { package: app.package, label: app.label }].slice(0, 30));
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

        <div>
          <Label>Counted</Label>
          <Segmented
            label="Counted"
            value={counting}
            onChange={setCounting}
            className="flex w-full"
            options={[
              { value: "day", label: "Per day" },
              { value: "visit", label: "Per visit" },
            ]}
          />
          <p className="mt-1.5 px-1 text-xs text-faint">
            {counting === "day"
              ? "Starts at zero every day at midnight."
              : `Starts at zero once you've been away from these apps for ${VISIT_GAP_MINUTES} min.`}
          </p>
        </div>

        <div>
          <Label>What happens</Label>
          <ol className="flex flex-col gap-2" aria-label="Steps">
            {steps.map((step, i) => (
              <li key={step.key} className="flex flex-col gap-2.5 rounded-2xl border border-line p-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted">After</span>
                  <MinutesField
                    value={step.after}
                    onChange={(after) => patchStep(step.key, { after })}
                    label={`Step ${i + 1}: after how many minutes`}
                  />
                  <span className="text-sm text-muted">min in total</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ml-auto size-9"
                    aria-label={`Remove step ${i + 1}`}
                    onClick={() => setSteps((list) => list.filter((s) => s.key !== step.key))}
                  >
                    <X />
                  </Button>
                </div>
                <Segmented
                  size="sm"
                  label={`Step ${i + 1}: what happens`}
                  value={step.action}
                  onChange={(action) => patchStep(step.key, { action })}
                  className="flex w-full"
                  options={(["warn", "wait", "close"] as const).map((value) => ({ value, label: ACTION_LABEL[value] }))}
                />
                {step.action === "wait" && (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted">Wait</span>
                    <MinutesField
                      value={step.wait}
                      onChange={(wait) => patchStep(step.key, { wait })}
                      label={`Step ${i + 1}: wait how many minutes`}
                    />
                    <span className="text-sm text-muted">min before going on</span>
                  </div>
                )}
              </li>
            ))}
          </ol>
          {steps.length < MAX_STEPS && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1.5"
              onClick={() => {
                const last = toInt(steps.at(-1)?.after ?? "", 1, MAX_MINUTES, 0);
                setSteps((list) => [
                  ...list,
                  { key: newId(), after: String(Math.min(MAX_MINUTES, last + 20)), action: "warn", wait: "5" },
                ]);
              }}
            >
              <Plus /> Add a step
            </Button>
          )}
          <p className="mt-1.5 px-1 text-xs text-faint">
            Warning: a note you can wave away. Wait: a countdown before you can go on. Close it: back to the home
            screen, and the apps stay closed for the rest of the {counting === "day" ? "day" : "visit"}.
          </p>
        </div>

        {steps.length > 0 && lastAction !== "close" && (
          <div className="border-t border-line pt-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium">Then again</div>
                <div className="text-sm text-muted">The last step, while you stay</div>
              </div>
              <Switch checked={repeat} onCheckedChange={setRepeat} label="Repeat the last step" />
            </div>
            {repeat && (
              <div className="mt-2.5 flex items-center gap-2">
                <span className="text-sm text-muted">Every</span>
                <MinutesField value={repeatEvery} onChange={setRepeatEvery} label="Again every how many minutes" />
                <span className="text-sm text-muted">min</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function MinutesField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
      inputMode="numeric"
      aria-label={label}
      className="field h-9 w-14 rounded-xl px-2 text-center text-[0.95rem] tabular outline-none well focus:border-(--field-focus)"
    />
  );
}
