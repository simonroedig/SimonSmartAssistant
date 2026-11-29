"use client";

import { AlertTriangle, EyeOff, GraduationCap, Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Section } from "@/components/settings/section";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { newId } from "@/data/core";
import { useDeleteSectionBlock, useSaveSectionBlock, useSectionBlocks } from "@/data/sections";
import { rankApps } from "@/lib/app-search";
import { type LauncherApp, launcher, useIsLauncher, useLauncherState } from "@/lib/launcher";
import {
  ACTION_TEXT,
  cleanMarkers,
  readSection,
  SECTION_PRESETS,
  type SectionAction,
  type SectionBlock,
} from "@/lib/sections";
import { FIELD_FOCUS } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** A section being taught on the phone (kept across leaving the launcher, even a reload). */
type Draft = { id: string; package: string; label: string; name: string; action: SectionAction; enabled: boolean };
const DRAFT_KEY = "ssa:teach-draft";

function readDraft(): Draft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    return draft && typeof draft.package === "string" ? draft : null;
  } catch {
    return null;
  }
}

function writeDraft(draft: Draft | null) {
  try {
    if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Private mode: teaching then only finishes while the page stays open.
  }
}

type Learned = { draft: Draft; markers: string[] };

/** What the phone learned for the section being taught (null: nothing to store yet). */
async function learnedOnPhone(): Promise<Learned | null> {
  const draft = readDraft();
  if (!draft) return null;
  const result = await launcher.teachResult();
  return result?.state === "done" ? { draft, markers: cleanMarkers(result.markers) } : null;
}

/**
 * Settings, in the launcher app: parts of apps to stay out of – YouTube Shorts, Snapchat's
 * Spotlight. The phone learns what such a screen looks like (the names of its parts, never
 * what's on it) and closes the app there.
 */
export function SectionsSection() {
  const isLauncher = useIsLauncher();
  const { features, filter, apps } = useLauncherState();
  const { data } = useSectionBlocks(isLauncher);
  const save = useSaveSectionBlock();
  const [editing, setEditing] = useState<{ section: SectionBlock | null } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(readDraft);
  const [failed, setFailed] = useState(false);
  const supported = isLauncher && features.includes("sections");

  // Back from teaching (or after a reload): store what the phone learned.
  const { mutate: saveSection } = save;
  const apply = useCallback(
    (learned: Learned | null) => {
      if (!learned) return;
      const { draft: done, markers } = learned;
      if (markers.length === 0) {
        setFailed(true);
        return;
      }
      saveSection({ ...done, markers });
      writeDraft(null);
      setDraft(null);
      setFailed(false);
      void launcher.teachClear();
      toast.success(
        `Learned “${done.name}” – ${done.label || "the app"} now ${done.action === "home" ? "closes" : "goes back"} there.`,
      );
    },
    [saveSection],
  );

  // Back from teaching (or after a reload): store what the phone learned.
  useEffect(() => {
    if (!supported) return;
    const check = () => void learnedOnPhone().then(apply);
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [supported, apply]);

  if (!supported) return null;

  const sections = (data ?? []).map(readSection);
  const byPackage = new Map((apps ?? []).map((a) => [a.package, a]));

  const teach = async (next: Draft) => {
    const answer = await launcher.teachSection(next.package);
    if (answer?.ok !== true) {
      toast.warning("Turn on the accessibility service first – the phone needs it to see the screens.");
      return;
    }
    writeDraft(next);
    setDraft(next);
    setFailed(false);
  };

  const cancel = () => {
    writeDraft(null);
    setDraft(null);
    setFailed(false);
    void launcher.teachClear();
  };

  return (
    <Section
      icon={<EyeOff />}
      title="Blocked sections"
      description="Parts of apps to stay out of, like YouTube Shorts or Snapchat's Spotlight: open one and the app closes. The phone learns what the screen looks like – the names of its parts, never what's on it."
    >
      {sections.length > 0 && (
        <ul className="flex flex-col pb-3" aria-label="Blocked sections">
          {sections.map((section) => {
            const icon = byPackage.get(section.package)?.icon;
            const app = byPackage.get(section.package)?.label || section.label || section.package;
            return (
              <li
                key={section.id}
                className="flex items-center gap-3 border-t border-line py-2 first:border-t-0 first:pt-0"
              >
                <button
                  type="button"
                  onClick={() => setEditing({ section })}
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-3 py-1 text-left",
                    !section.enabled && "opacity-55",
                  )}
                >
                  {icon ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={icon} alt="" className="size-8 shrink-0 rounded-lg" draggable={false} />
                  ) : (
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-sunken">
                      <EyeOff className="size-4 text-faint" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {app} · {section.name}
                    </span>
                    <span className="block text-sm text-muted">{ACTION_TEXT[section.action]}</span>
                  </span>
                </button>
                <Switch
                  checked={section.enabled}
                  label={`Block ${app} · ${section.name}`}
                  onCheckedChange={(enabled) => save.mutate({ ...section, enabled })}
                />
              </li>
            );
          })}
        </ul>
      )}

      {draft && (
        <div
          className={cn(
            "mb-3 rounded-2xl p-3.5 text-sm",
            failed ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" : "well",
          )}
          role="status"
        >
          <div className="flex items-start gap-2">
            {failed ? (
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            ) : (
              <GraduationCap className="mt-0.5 size-4 shrink-0 text-accent" />
            )}
            <div className="min-w-0 flex-1">
              <div className="font-semibold">
                {failed ? "Couldn't tell it apart" : "Teaching"}: {draft.label || draft.package} · {draft.name}
              </div>
              <p className={cn("mt-1", !failed && "text-muted")}>
                {failed
                  ? "Mark at least one other screen with “Fine here” and the section with “Block this”, then tap Done."
                  : "In the app, a small bar shows at the top. Open 2–3 screens that are fine (e.g. chats, camera) and tap “Fine here” on each, then open the part to block and tap “Block this”. Done brings you back here."}
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={cancel}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={() => void teach(draft)}>
              {failed ? "Try again" : "Open the app again"}
            </Button>
          </div>
        </div>
      )}

      <Button
        variant="ghost"
        className={cn("w-full justify-start", sections.length > 0 && "border-t border-line")}
        onClick={() => setEditing({ section: null })}
      >
        <Plus /> Add a section
      </Button>

      {filter && !filter.enabled && (sections.length > 0 || draft) && (
        <div className="mt-3.5 flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            Not checked yet: the phone needs the accessibility service (the same as for blocked apps).
          </span>
          <Button variant="primary" size="sm" onClick={() => void launcher.openFilterSettings()}>
            Turn on
          </Button>
        </div>
      )}

      <SectionSheet
        editing={editing}
        onClose={() => setEditing(null)}
        onTeach={(next) => {
          setEditing(null);
          void teach(next);
        }}
      />
    </Section>
  );
}

function SectionSheet({
  editing,
  onClose,
  onTeach,
}: {
  editing: { section: SectionBlock | null } | null;
  onClose: () => void;
  onTeach: (draft: Draft) => void;
}) {
  // A fresh form per opening, kept while the sheet animates out.
  const [shown, setShown] = useState({ editing, count: 0 });
  if (editing && editing !== shown.editing) setShown({ editing, count: shown.count + 1 });
  if (!shown.editing) return null;
  return (
    <SectionForm
      key={shown.count}
      section={shown.editing.section}
      open={editing !== null}
      onClose={onClose}
      onTeach={onTeach}
    />
  );
}

function SectionForm({
  section,
  open,
  onClose,
  onTeach,
}: {
  section: SectionBlock | null;
  open: boolean;
  onClose: () => void;
  onTeach: (draft: Draft) => void;
}) {
  const { apps } = useLauncherState();
  const save = useSaveSectionBlock();
  const remove = useDeleteSectionBlock();
  const [app, setApp] = useState<{ package: string; label: string } | null>(
    section ? { package: section.package, label: section.label } : null,
  );
  const [name, setName] = useState(section?.name ?? "");
  const [action, setAction] = useState<SectionAction>(section?.action ?? "home");
  const [query, setQuery] = useState("");
  const [handled, setHandled] = useState(false);

  const byPackage = new Map((apps ?? []).map((a) => [a.package, a]));
  const term = query.trim().toLowerCase();
  const matches = term ? rankApps(apps ?? [], term) : [];
  const preset = app ? SECTION_PRESETS.find((p) => p.package === app.package) : undefined;
  const trimmed = name.trim().slice(0, 60);

  const pick = (picked: LauncherApp) => {
    setApp({ package: picked.package, label: picked.label });
    setQuery("");
    const found = SECTION_PRESETS.find((p) => p.package === picked.package);
    if (found && !name.trim()) setName(found.name);
  };

  const draft = (): Draft | null =>
    app && trimmed
      ? { id: section?.id ?? newId(), package: app.package, label: app.label, name: trimmed, action, enabled: true }
      : null;

  const close = () => {
    if (!open) return;
    if (!handled && section) {
      if (!trimmed) toast.warning("A section needs a name – it stays as it was.");
      else if (trimmed !== section.name || action !== section.action)
        save.mutate({ ...section, name: trimmed, action });
    }
    onClose();
  };

  const icon = app ? byPackage.get(app.package)?.icon : undefined;

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title={section ? "Blocked section" : "New blocked section"}
      className={FIELD_FOCUS.quiet}
      footer={
        <>
          {section && (
            <Button
              variant="danger"
              size="icon"
              aria-label="Delete this blocked section"
              onClick={() => {
                setHandled(true);
                remove.mutate(section.id);
                toast("Blocked section deleted", { action: { label: "Undo", onClick: () => save.mutate(section) } });
                onClose();
              }}
            >
              <Trash2 />
            </Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={close}>
            {section ? "Done" : "Cancel"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div>
          <Label htmlFor="section-app">App</Label>
          {app && !term ? (
            <button
              type="button"
              onClick={() => (section ? undefined : setApp(null))}
              disabled={!!section}
              className="flex h-12 w-full items-center gap-3 rounded-2xl px-3 text-left well"
              aria-label={section ? app.label : `Change the app (${app.label})`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {icon && <img src={icon} alt="" className="size-8" draggable={false} />}
              <span className="min-w-0 flex-1 truncate font-medium">{app.label || app.package}</span>
              {!section && <span className="text-sm text-muted">Change</span>}
            </button>
          ) : (
            <>
              <label className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3.5 size-[18px] text-faint" />
                <input
                  id="section-app"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find the app…"
                  autoComplete="off"
                  className="field h-11 w-full rounded-2xl pr-3 pl-11 text-[0.95rem] outline-none well placeholder:text-faint focus:border-(--field-focus)"
                />
              </label>
              {term && (
                <ul
                  className="mt-2 flex max-h-60 flex-col gap-0.5 overflow-y-auto overscroll-contain"
                  aria-label="Apps to pick"
                >
                  {matches.length === 0 ? (
                    <li className="px-1 py-2 text-sm text-muted">No app called “{query.trim()}”.</li>
                  ) : (
                    matches.map((found) => (
                      <li key={found.package}>
                        <button
                          type="button"
                          onClick={() => pick(found)}
                          className="flex w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left transition-colors hover:bg-surface-hover"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={found.icon} alt="" className="size-8 shrink-0" draggable={false} />
                          <span className="min-w-0 flex-1 truncate font-medium">{found.label}</span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </>
          )}
        </div>

        <div>
          <Label htmlFor="section-name">Which part</Label>
          <Input
            id="section-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Spotlight, Shorts, Discover …"
            maxLength={60}
          />
        </div>

        <div>
          <Label>There</Label>
          <Segmented
            label="What happens there"
            value={action}
            onChange={setAction}
            className="flex w-full"
            options={[
              { value: "home", label: "Close the app" },
              { value: "back", label: "Go back" },
            ]}
          />
        </div>

        <div className="flex flex-col gap-2">
          {preset && !section && (
            <Button
              variant="primary"
              disabled={!draft()}
              onClick={() => {
                const next = draft();
                if (!next) return;
                setHandled(true);
                save.mutate({ ...next, markers: preset.markers });
                toast.success(`${preset.label} · ${next.name} is blocked.`);
                onClose();
              }}
            >
              Use the built-in {preset.label} {preset.name}
            </Button>
          )}
          <Button
            variant={preset && !section ? "ghost" : "primary"}
            disabled={!draft()}
            onClick={() => {
              const next = draft();
              if (!next) return;
              if (section) save.mutate({ ...section, name: next.name, action: next.action });
              setHandled(true);
              onTeach(section ? { ...next, enabled: section.enabled } : next);
            }}
          >
            <GraduationCap /> {section ? "Teach it again" : "Teach it on the phone"}
          </Button>
          <p className="px-1 text-xs text-faint">
            {preset && !section
              ? `The built-in one knows ${preset.label} ${preset.name} as of today; if the app changes, teach it.`
              : "Opens the app with a small bar: mark a few screens as fine and the part to block."}
          </p>
        </div>
      </div>
    </Sheet>
  );
}
