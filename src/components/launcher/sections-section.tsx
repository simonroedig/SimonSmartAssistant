"use client";

import { AlertTriangle, EyeOff, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Section } from "@/components/settings/section";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { newId } from "@/data/core";
import { useDeleteSectionBlock, useSaveSectionBlock, useSectionBlocks } from "@/data/sections";
import { launcher, useIsLauncher, useLauncherState } from "@/lib/launcher";
import {
  ACTION_TEXT,
  presetOf,
  readSection,
  SECTION_PRESETS,
  type SectionAction,
  type SectionBlock,
} from "@/lib/sections";
import { cn } from "@/lib/utils";

/** A row of the list: a built-in section (saved once switched on), or one saved earlier. */
type Entry = { key: string; package: string; label: string; name: string; saved: SectionBlock | null; preset: boolean };

/**
 * Settings, in the launcher app: parts of apps to stay out of – YouTube Shorts, Snapchat's
 * Stories, Spotlight and Discover. Switched on, the phone closes the app there (or goes
 * back). It looks only for a few fixed words of the app's layout, nothing else.
 */
export function SectionsSection() {
  const isLauncher = useIsLauncher();
  const { features, filter, apps } = useLauncherState();
  const { data } = useSectionBlocks(isLauncher);
  const save = useSaveSectionBlock();
  const [editing, setEditing] = useState<SectionBlock | null>(null);

  if (!isLauncher || !features.includes("sections")) return null;

  const saved = (data ?? []).map(readSection);
  const byPackage = new Map((apps ?? []).map((a) => [a.package, a]));
  const entries: Entry[] = [
    ...SECTION_PRESETS.map((p) => ({
      key: `${p.package}/${p.name}`,
      package: p.package,
      label: p.label,
      name: p.name,
      saved: saved.find((s) => presetOf(s) === p) ?? null,
      preset: true,
    })),
    ...saved
      .filter((s) => !presetOf(s))
      .map((s) => ({ key: s.id, package: s.package, label: s.label, name: s.name, saved: s, preset: false })),
  ];
  const anyOn = saved.some((s) => s.enabled);

  const toggle = (entry: Entry, enabled: boolean) => {
    if (entry.saved) {
      save.mutate({ ...entry.saved, enabled });
      return;
    }
    const preset = SECTION_PRESETS.find((p) => p.package === entry.package && p.name === entry.name);
    if (!preset) return;
    save.mutate({
      id: newId(),
      package: preset.package,
      label: byPackage.get(preset.package)?.label || preset.label,
      name: preset.name,
      markers: preset.markers,
      action: preset.action,
      enabled,
    });
  };

  return (
    <Section
      icon={<EyeOff />}
      title="Blocked sections"
      description="Parts of apps to stay out of. Open one and the app goes back or closes. The phone only looks for a few fixed words of the app's layout (like the picked tab) – nothing else on the screen."
    >
      <ul className="flex flex-col" aria-label="Blocked sections">
        {entries.map((entry) => {
          const app = byPackage.get(entry.package);
          const on = entry.saved?.enabled === true;
          const missing = !app && apps !== null;
          return (
            <li
              key={entry.key}
              className="flex items-center gap-3 border-t border-line py-2 first:border-t-0 first:pt-0"
            >
              <button
                type="button"
                disabled={!entry.saved}
                onClick={() => entry.saved && setEditing(entry.saved)}
                className={cn("flex min-w-0 flex-1 items-center gap-3 py-1 text-left", !on && "opacity-55")}
                aria-label={`${entry.label} · ${entry.name}`}
              >
                {app?.icon ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={app.icon} alt="" className="size-8 shrink-0 rounded-lg" draggable={false} />
                ) : (
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-sunken">
                    <EyeOff className="size-4 text-faint" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {entry.label} · {entry.name}
                  </span>
                  <span className="block text-sm text-muted">
                    {missing ? "Not on this phone" : on && entry.saved ? ACTION_TEXT[entry.saved.action] : "Off"}
                  </span>
                </span>
              </button>
              <Switch
                checked={on}
                label={`Block ${entry.label} · ${entry.name}`}
                onCheckedChange={(enabled) => toggle(entry, enabled)}
              />
            </li>
          );
        })}
      </ul>

      {anyOn && filter && !filter.enabled && (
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

      <SectionSheet section={editing} onClose={() => setEditing(null)} />
    </Section>
  );
}

function SectionSheet({ section, onClose }: { section: SectionBlock | null; onClose: () => void }) {
  // A fresh form per opening, kept while the sheet animates out.
  const [shown, setShown] = useState({ section, count: 0 });
  if (section && section !== shown.section) setShown({ section, count: shown.count + 1 });
  if (!shown.section) return null;
  return <SectionForm key={shown.count} section={shown.section} open={section !== null} onClose={onClose} />;
}

function SectionForm({ section, open, onClose }: { section: SectionBlock; open: boolean; onClose: () => void }) {
  const save = useSaveSectionBlock();
  const remove = useDeleteSectionBlock();
  const [action, setAction] = useState<SectionAction>(section.action);
  const [handled, setHandled] = useState(false);
  const builtIn = presetOf(section) !== undefined;

  const close = () => {
    if (!open) return;
    if (!handled && action !== section.action) save.mutate({ ...section, action });
    onClose();
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title={`${section.label} · ${section.name}`}
      size="sm"
      footer={
        <>
          {!builtIn && (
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
            Done
          </Button>
        </>
      }
    >
      <Label>There</Label>
      <Segmented
        label="What happens there"
        value={action}
        onChange={setAction}
        className="flex w-full"
        options={[
          { value: "back", label: "Go back" },
          { value: "home", label: "Close the app" },
        ]}
      />
      <p className="mt-1.5 px-1 text-xs text-faint">
        Going back keeps you in the app (e.g. to watch other videos); closing goes to the home screen.
      </p>
    </Sheet>
  );
}
