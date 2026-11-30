"use client";

import type { QueryKey } from "@tanstack/react-query";
import { type DayKey, fromDayKey } from "@/lib/date";
import { createClient } from "@/lib/supabase/client";
import { sessionDay } from "@/lib/work-time";
import {
  newId,
  nowIso,
  queryKeys,
  useAppQuery,
  useOptimisticMutation,
  type WorkSessionRow,
  type WorkWeekRow,
} from "./core";

/** Stretches from `from` on, plus one still running from before – oldest first. */
export function useWorkSessions(from: DayKey | null) {
  return useAppQuery({
    queryKey: queryKeys.workSessionsSince(from ?? ""),
    enabled: from !== null,
    queryFn: async () => {
      const since = fromDayKey(from!).toISOString();
      const { data, error } = await createClient()
        .from("work_sessions")
        .select("*")
        .or(`started_at.gte.${since},ended_at.is.null`)
        .order("started_at");
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

/** Does a cached list (from its day on) cover a stretch starting then? */
function covers(key: QueryKey, started: string): boolean {
  const from = key[1];
  return typeof from === "string" && from !== "" && sessionDay({ started_at: started } as WorkSessionRow) >= from;
}

const sorted = (rows: WorkSessionRow[]) => [...rows].sort((a, b) => a.started_at.localeCompare(b.started_at));

export function useClockIn() {
  return useOptimisticMutation<{ id: string; at: string }>({
    table: "work_sessions",
    queryKey: queryKeys.workSessions,
    errorTitle: "Couldn't clock in",
    mutationFn: async ({ id, at }) => {
      const { error } = await createClient().from("work_sessions").insert({ id, started_at: at });
      if (error) throw error;
    },
    update: (data, { id, at }) => {
      const row: WorkSessionRow = {
        id,
        user_id: "",
        started_at: at,
        ended_at: null,
        break_minutes: 0,
        created_at: at,
        updated_at: at,
      };
      return sorted([...((data ?? []) as WorkSessionRow[]), row]);
    },
  });
}

/** Ends a stretch (or, with `at: null`, lets it run again – undo). */
export function useClockOut() {
  return useOptimisticMutation<{ id: string; at: string | null }>({
    table: "work_sessions",
    queryKey: queryKeys.workSessions,
    errorTitle: "Couldn't clock out",
    mutationFn: async ({ id, at }) => {
      const { error } = await createClient().from("work_sessions").update({ ended_at: at }).eq("id", id);
      if (error) throw error;
    },
    update: (data, { id, at }) =>
      ((data ?? []) as WorkSessionRow[]).map((s) => (s.id === id ? { ...s, ended_at: at, updated_at: nowIso() } : s)),
  });
}

export type WorkDayInput = { id?: string; started_at: string; ended_at: string | null; break_minutes: number };

/** A day's stretches as edited: these stay (new ones added), the rest of that day goes. */
export function useSaveWorkDay() {
  return useOptimisticMutation<{ remove: string[]; rows: WorkDayInput[] }>({
    table: "work_sessions",
    queryKey: queryKeys.workSessions,
    errorTitle: "Couldn't save the day",
    mutationFn: async ({ remove, rows }) => {
      const supabase = createClient();
      if (remove.length) {
        const { error } = await supabase.from("work_sessions").delete().in("id", remove);
        if (error) throw error;
      }
      // One at a time, oldest first: the one still running is never a second one.
      const ended = rows.filter((r) => r.ended_at);
      const running = rows.filter((r) => !r.ended_at);
      for (const list of [ended, running]) {
        if (!list.length) continue;
        const { error } = await supabase.from("work_sessions").upsert(
          list.map((r) => ({ ...r, id: r.id ?? newId() })),
          { defaultToNull: false },
        );
        if (error) throw error;
      }
    },
    update: (data, { remove, rows }, key) => {
      const now = nowIso();
      const keep = ((data ?? []) as WorkSessionRow[]).filter(
        (s) => !remove.includes(s.id) && !rows.some((r) => r.id === s.id),
      );
      const fresh = rows
        .filter((r) => covers(key, r.started_at))
        .map((r) => ({ id: r.id ?? newId(), user_id: "", created_at: now, updated_at: now, ...r }) as WorkSessionRow);
      return sorted([...keep, ...fresh]);
    },
  });
}

/** Each week's own target, where one was set. */
export function useWorkWeeks() {
  return useAppQuery({
    queryKey: queryKeys.workWeeks,
    queryFn: async () => {
      const { data, error } = await createClient().from("work_weeks").select("*").order("week", { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

/** Sets a week's target (null: none). */
export function useSetWeekTarget() {
  return useOptimisticMutation<{ week: DayKey; minutes: number | null }>({
    table: "work_weeks",
    queryKey: queryKeys.workWeeks,
    errorTitle: "Couldn't save the week's hours",
    mutationFn: async ({ week, minutes }) => {
      const supabase = createClient();
      const { error } =
        minutes === null
          ? await supabase.from("work_weeks").delete().eq("week", week)
          : await supabase
              .from("work_weeks")
              .upsert({ week, target_minutes: minutes }, { onConflict: "user_id,week", defaultToNull: false });
      if (error) throw error;
    },
    update: (data, { week, minutes }) => {
      const rest = ((data ?? []) as WorkWeekRow[]).filter((w) => w.week !== week);
      if (minutes === null) return rest;
      const now = nowIso();
      return [{ id: newId(), user_id: "", week, target_minutes: minutes, created_at: now, updated_at: now }, ...rest];
    },
  });
}
