"use client";

import type { AppsPagePrefs } from "@/lib/apps-page";
import { useSettings, useSettingsRow, useUpdateSettings } from "./settings";

/** The launcher's Apps page settings (in the account) and their changes. */
export function useAppsPage() {
  const { settings, isLoading } = useSettings();
  const row = useSettingsRow();
  const update = useUpdateSettings();
  const prefs = settings.appsPage;
  return {
    prefs,
    isLoading,
    save(patch: Partial<AppsPagePrefs>) {
      const current = row.data;
      if (current) update.mutate({ current, appsPage: { ...prefs, ...patch } });
    },
  };
}
