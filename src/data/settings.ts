"use client";

import { useMemo } from "react";
import type { Json } from "@/lib/database.types";
import { DEFAULT_ICON_HINTS, type IconHintPreferences, parseIconHints } from "@/lib/icon-hints";
import { DEFAULT_HOLIDAY_REGION, type HolidayRegion, isHolidayRegion } from "@/lib/holidays";
import { DEFAULT_NAVIGATION, type NavigationPreferences, parseNavigation } from "@/lib/navigation";
import { DEFAULT_SLEEP_SCHEDULE, normalizeSleepSchedule, type SleepSchedule } from "@/lib/sleep";
import { createClient } from "@/lib/supabase/client";
import { type AppsPagePrefs, DEFAULT_APPS_PAGE, parseAppsPage } from "@/lib/apps-page";
import { DEFAULT_SUPPLEMENTS, parseSupplements, type SupplementPrefs } from "@/lib/supplements";
import type { WeatherLocation } from "@/lib/weather/open-meteo";
import { queryKeys, useOptimisticMutation, type UserSettingsRow, useAppQuery } from "./core";

export type PlannerPreferences = {
  /** Drag/resize grid in minutes. */
  snap: 5 | 10 | 15 | 30;
  /** Length of a newly created block in minutes. */
  defaultDuration: number;
  /** Clocking in and out right on Home (otherwise: Planner → Work time). */
  showClockOnHome: boolean;
  /** Home's clock-in bar steps aside on weekends and public holidays (unless clocked in). */
  hideClockOnDaysOff: boolean;
};

/** What the planner shows besides your own blocks. */
export type CalendarPreferences = {
  holidays: boolean;
  /** Summer/winter time changes (last Sunday of March and October). */
  clockChanges: boolean;
  /** German state whose public holidays apply. */
  region: HolidayRegion;
  birthdays: boolean;
};

export type Settings = {
  location: WeatherLocation | null;
  sleepSchedule: SleepSchedule;
  planner: PlannerPreferences;
  calendar: CalendarPreferences;
  navigation: NavigationPreferences;
  hints: IconHintPreferences;
  backup: BackupPreferences;
  /** The supplement plan and what was taken (Mind → Supplements, a reminder on Home). */
  supplements: SupplementPrefs;
  /** The launcher's Apps page: the main AI and the work apps by the thumb. */
  appsPage: AppsPagePrefs;
};

/** When the last backup was downloaded (any device). */
export type BackupPreferences = { lastAt: string | null };

function parseBackup(value: unknown): BackupPreferences {
  const v = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return { lastAt: typeof v.lastAt === "string" ? v.lastAt : null };
}

export const DEFAULT_PLANNER_PREFERENCES: PlannerPreferences = {
  snap: 15,
  defaultDuration: 60,
  showClockOnHome: false,
  hideClockOnDaysOff: true,
};
export const DEFAULT_CALENDAR_PREFERENCES: CalendarPreferences = {
  holidays: true,
  clockChanges: true,
  region: DEFAULT_HOLIDAY_REGION,
  birthdays: true,
};

function parseLocation(value: Json | null): WeatherLocation | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.name !== "string" || typeof v.latitude !== "number" || typeof v.longitude !== "number") return null;
  return {
    name: v.name,
    region: typeof v.region === "string" ? v.region : null,
    country: typeof v.country === "string" ? v.country : null,
    latitude: v.latitude,
    longitude: v.longitude,
    timezone: typeof v.timezone === "string" ? v.timezone : null,
  };
}

function preferencesOf(value: Json): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function parsePlanner(value: Json): PlannerPreferences {
  const prefs = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const planner = (prefs.planner ?? {}) as Record<string, unknown>;
  const snap = [5, 10, 15, 30].includes(planner.snap as number)
    ? (planner.snap as PlannerPreferences["snap"])
    : DEFAULT_PLANNER_PREFERENCES.snap;
  const duration =
    typeof planner.defaultDuration === "number" && planner.defaultDuration >= 15 && planner.defaultDuration <= 240
      ? planner.defaultDuration
      : DEFAULT_PLANNER_PREFERENCES.defaultDuration;
  const hideClockOnDaysOff =
    typeof planner.hideClockOnDaysOff === "boolean"
      ? planner.hideClockOnDaysOff
      : DEFAULT_PLANNER_PREFERENCES.hideClockOnDaysOff;
  const showClockOnHome =
    typeof planner.showClockOnHome === "boolean"
      ? planner.showClockOnHome
      : DEFAULT_PLANNER_PREFERENCES.showClockOnHome;
  return { snap, defaultDuration: duration, showClockOnHome, hideClockOnDaysOff };
}

function parseCalendar(value: Json): CalendarPreferences {
  const prefs = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const calendar = (prefs.calendar ?? {}) as Record<string, unknown>;
  return {
    holidays: typeof calendar.holidays === "boolean" ? calendar.holidays : DEFAULT_CALENDAR_PREFERENCES.holidays,
    clockChanges:
      typeof calendar.clockChanges === "boolean" ? calendar.clockChanges : DEFAULT_CALENDAR_PREFERENCES.clockChanges,
    region: isHolidayRegion(calendar.region) ? calendar.region : DEFAULT_CALENDAR_PREFERENCES.region,
    birthdays: typeof calendar.birthdays === "boolean" ? calendar.birthdays : DEFAULT_CALENDAR_PREFERENCES.birthdays,
  };
}

export function parseSettings(row: UserSettingsRow | null): Settings {
  if (!row) {
    return {
      location: null,
      sleepSchedule: DEFAULT_SLEEP_SCHEDULE,
      planner: DEFAULT_PLANNER_PREFERENCES,
      calendar: DEFAULT_CALENDAR_PREFERENCES,
      navigation: DEFAULT_NAVIGATION,
      hints: DEFAULT_ICON_HINTS,
      backup: { lastAt: null },
      supplements: DEFAULT_SUPPLEMENTS,
      appsPage: DEFAULT_APPS_PAGE,
    };
  }
  return {
    location: parseLocation(row.location),
    sleepSchedule: normalizeSleepSchedule(row.sleep_schedule),
    planner: parsePlanner(row.preferences),
    calendar: parseCalendar(row.preferences),
    navigation: parseNavigation(preferencesOf(row.preferences).navigation),
    hints: parseIconHints(preferencesOf(row.preferences).hints),
    backup: parseBackup(preferencesOf(row.preferences).backup),
    supplements: parseSupplements(preferencesOf(row.preferences).supplements),
    appsPage: parseAppsPage(preferencesOf(row.preferences).appsPage),
  };
}

/** Settings row of the signed-in user; created with defaults on first use. */
export function useSettingsRow() {
  return useAppQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase.from("user_settings").select("*").maybeSingle();
      if (error) throw error;
      if (data) return data;

      const { data: created, error: insertError } = await supabase
        .from("user_settings")
        .upsert({ preferences: {} }, { onConflict: "user_id", ignoreDuplicates: true })
        .select()
        .maybeSingle();
      if (insertError) throw insertError;
      if (created) return created;

      const { data: existing, error: retryError } = await supabase.from("user_settings").select("*").single();
      if (retryError) throw retryError;
      return existing;
    },
    staleTime: 60_000,
  });
}

export function useSettings(): { settings: Settings; isLoading: boolean; isError: boolean } {
  const query = useSettingsRow();
  // Parse once per row version: callers use the nested objects as effect dependencies.
  const settings = useMemo(() => parseSettings(query.data ?? null), [query.data]);
  return { settings, isLoading: query.isLoading, isError: query.isError };
}

type SettingsPatch = {
  location?: WeatherLocation | null;
  sleepSchedule?: SleepSchedule;
  planner?: PlannerPreferences;
  calendar?: CalendarPreferences;
  navigation?: NavigationPreferences;
  hints?: IconHintPreferences;
  backup?: BackupPreferences;
  supplements?: SupplementPrefs;
  appsPage?: AppsPagePrefs;
};

/** The JSON preferences with the patched parts replaced. */
function patchPreferences(current: Json, patch: SettingsPatch): NonNullable<Json> {
  const prefs = (current && typeof current === "object" && !Array.isArray(current) ? current : {}) as Record<
    string,
    Json
  >;
  return {
    ...prefs,
    ...(patch.planner ? { planner: patch.planner } : {}),
    ...(patch.calendar ? { calendar: patch.calendar } : {}),
    ...(patch.navigation ? { navigation: patch.navigation } : {}),
    ...(patch.hints ? { hints: patch.hints } : {}),
    ...(patch.backup ? { backup: patch.backup } : {}),
    ...(patch.supplements ? { supplements: patch.supplements } : {}),
    ...(patch.appsPage ? { appsPage: patch.appsPage } : {}),
  } as unknown as NonNullable<Json>;
}

export function useUpdateSettings() {
  return useOptimisticMutation<SettingsPatch & { current: UserSettingsRow }>({
    table: "user_settings",
    queryKey: queryKeys.settings,
    errorTitle: "Couldn't save settings",
    mutationFn: async ({ current, ...patch }) => {
      const update: Partial<UserSettingsRow> = {};
      if (patch.location !== undefined) update.location = patch.location as unknown as Json;
      if (patch.sleepSchedule) update.sleep_schedule = patch.sleepSchedule as unknown as NonNullable<Json>;
      if (patch.planner || patch.calendar || patch.navigation || patch.hints || patch.backup || patch.supplements || patch.appsPage)
        update.preferences = patchPreferences(current.preferences, patch);
      const { error } = await createClient().from("user_settings").update(update).eq("user_id", current.user_id);
      if (error) throw error;
    },
    update: (data, { current, ...patch }) => {
      const row = (data ?? current) as UserSettingsRow;
      return {
        ...row,
        ...(patch.location !== undefined ? { location: patch.location as unknown as Json } : {}),
        ...(patch.sleepSchedule ? { sleep_schedule: patch.sleepSchedule as unknown as NonNullable<Json> } : {}),
        ...(patch.planner || patch.calendar || patch.navigation || patch.hints || patch.backup || patch.supplements || patch.appsPage
          ? { preferences: patchPreferences(row.preferences, patch) }
          : {}),
      };
    },
  });
}
