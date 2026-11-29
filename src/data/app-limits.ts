"use client";

import type { Json } from "@/lib/database.types";
import type { AppLimit } from "@/lib/app-limits";
import { createClient } from "@/lib/supabase/client";
import { type AppLimitRow, nowIso, queryKeys, useAppQuery, useOptimisticMutation } from "./core";

/** Time limits for apps on the phone (the launcher counts and enforces them). */
export function useAppLimits(enabled = true) {
  return useAppQuery({
    queryKey: queryKeys.appLimits,
    enabled,
    queryFn: async () => {
      const { data, error } = await createClient().from("app_limits").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

const toRow = (limit: AppLimit) => ({
  id: limit.id,
  apps: limit.apps as unknown as NonNullable<Json>,
  steps: limit.steps as unknown as NonNullable<Json>,
  counting: limit.counting,
  repeat_every: limit.repeatEvery,
  enabled: limit.enabled,
});

/** Adds a limit or saves a changed one. */
export function useSaveAppLimit() {
  return useOptimisticMutation<AppLimit>({
    table: "app_limits",
    queryKey: queryKeys.appLimits,
    errorTitle: "Couldn't save the time limit",
    mutationFn: async (limit) => {
      const { error } = await createClient().from("app_limits").upsert(toRow(limit));
      if (error) throw error;
    },
    update: (data, limit) => {
      const list = (data ?? []) as AppLimitRow[];
      const row = toRow(limit);
      if (list.some((l) => l.id === limit.id)) {
        return list.map((l) => (l.id === limit.id ? { ...l, ...row, updated_at: nowIso() } : l));
      }
      return [...list, { ...row, user_id: "", created_at: nowIso(), updated_at: nowIso() }];
    },
  });
}

export function useDeleteAppLimit() {
  return useOptimisticMutation<string>({
    table: "app_limits",
    queryKey: queryKeys.appLimits,
    errorTitle: "Couldn't delete the time limit",
    mutationFn: async (id) => {
      const { error } = await createClient().from("app_limits").delete().eq("id", id);
      if (error) throw error;
    },
    update: (data, id) => ((data ?? []) as AppLimitRow[]).filter((l) => l.id !== id),
  });
}
