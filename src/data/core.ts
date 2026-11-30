"use client";

import {
  type DefaultError,
  type QueryClient,
  type QueryKey,
  type UseQueryOptions,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { useHydrated } from "@/hooks/use-hydrated";
import type { Tables } from "@/lib/database.types";
import type { DayKey } from "@/lib/date";

export type ShoppingItem = Tables<"shopping_items">;
export type ShoppingHistoryEntry = Tables<"shopping_history">;
export type Todo = Tables<"todos">;
export type PlanBlock = Tables<"plan_blocks">;
export type DayNote = Tables<"day_notes">;
export type Note = Tables<"notes">;
export type Birthday = Tables<"birthdays">;
export type BlockedApp = Tables<"blocked_apps">;
export type AppLimitRow = Tables<"app_limits">;
export type SectionBlockRow = Tables<"section_blocks">;
export type NoteCategory = Tables<"note_categories">;
export type MediaTitle = Tables<"media_titles">;
export type MindItem = Tables<"mind_items">;
export type WorkSessionRow = Tables<"work_sessions">;
export type WorkWeekRow = Tables<"work_weeks">;
export type Briefing = Tables<"briefings">;
export type BriefingSettings = Tables<"briefing_settings">;
export type UserSettingsRow = Tables<"user_settings">;

/** Tables whose changes are streamed through Supabase Realtime. */
export type SyncedTable =
  | "user_settings"
  | "shopping_items"
  | "todos"
  | "plan_blocks"
  | "day_notes"
  | "notes"
  | "birthdays"
  | "blocked_apps"
  | "app_limits"
  | "section_blocks"
  | "note_categories"
  | "media_titles"
  | "mind_items"
  | "work_sessions"
  | "work_weeks"
  | "briefings"
  | "briefing_settings";

export const queryKeys = {
  settings: ["user_settings"] as const,
  shopping: ["shopping_items"] as const,
  shoppingHistory: ["shopping_history"] as const,
  todos: ["todos"] as const,
  blocks: ["plan_blocks"] as const,
  blockRange: (from: DayKey, to: DayKey) => ["plan_blocks", from, to] as const,
  dayNotes: ["day_notes"] as const,
  dayNoteRange: (from: DayKey, to: DayKey) => ["day_notes", from, to] as const,
  notes: ["notes"] as const,
  /** Notes in the vault – only fetched while it's open, never stored on the device. */
  vaultNotes: ["notes", "vault"] as const,
  noteCategories: ["note_categories"] as const,
  vaultStatus: ["vault_status"] as const,
  birthdays: ["birthdays"] as const,
  blockedApps: ["blocked_apps"] as const,
  appLimits: ["app_limits"] as const,
  sectionBlocks: ["section_blocks"] as const,
  media: ["media_titles"] as const,
  mind: ["mind_items"] as const,
  workSessions: ["work_sessions"] as const,
  /** Stretches from that day on (and one still running). */
  workSessionsSince: (from: DayKey) => ["work_sessions", from] as const,
  workWeeks: ["work_weeks"] as const,
  briefings: ["briefings"] as const,
  briefingSettings: ["briefing_settings"] as const,
  /** A show's episodes from TVmaze (public data, cached on the device). */
  episodes: (tvmazeId: number) => ["tvmaze", "episodes", tvmazeId] as const,
  weather: (lat: number, lon: number) => ["weather", lat.toFixed(3), lon.toFixed(3)] as const,
  air: (lat: number, lon: number) => ["air", lat.toFixed(3), lon.toFixed(3)] as const,
};

/**
 * `useQuery` that has no data until the page is hydrated. The server never has
 * data, but the browser may already have restored its cache by the time a page
 * hydrates – rendering that would not match the server's HTML.
 */
export function useAppQuery<
  TQueryFnData = unknown,
  TError = DefaultError,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(options: UseQueryOptions<TQueryFnData, TError, TData, TQueryKey>): UseQueryResult<TData, TError> {
  const result = useQuery(options);
  const hydrated = useHydrated();
  if (hydrated) return result;
  return {
    ...result,
    data: undefined,
    status: "pending",
    isPending: true,
    isLoading: true,
    isSuccess: false,
    isError: false,
    error: null,
  } as UseQueryResult<TData, TError>;
}

export function describeError(error: unknown): string {
  if (typeof navigator !== "undefined" && !navigator.onLine)
    return "You're offline – changes will sync when you're back.";
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Please try again.";
}

/** Errors worth another try: the network, a timeout, the server, an expired sign-in. */
export function isTransient(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { message, code, status } = error as { message?: unknown; code?: unknown; status?: unknown };
  if (typeof status === "number" && (status >= 500 || status === 401 || status === 408)) return true;
  if (code === "PGRST301" || code === "PGRST303") return true;
  return typeof message === "string" && /fetch|network|timeout|jwt|load failed/i.test(message);
}

type Snapshot = [QueryKey, unknown][];

function restore(queryClient: QueryClient, snapshot: Snapshot | undefined) {
  snapshot?.forEach(([key, data]) => queryClient.setQueryData(key, data));
}

/**
 * Mutation with an optimistic cache update for every cached query under
 * `queryKey`. On error the previous state is restored and a toast explains
 * what happened. Realtime and the final refetch reconcile with the server.
 */
export function useOptimisticMutation<TVars>({
  table,
  queryKey,
  mutationFn,
  update,
  errorTitle,
  alsoInvalidate = [],
}: {
  table: string;
  queryKey: QueryKey;
  mutationFn: (vars: TVars) => Promise<void>;
  update: (data: unknown, vars: TVars, key: QueryKey) => unknown;
  errorTitle: string;
  alsoInvalidate?: QueryKey[];
}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: [table],
    mutationFn,
    // A dropped connection or a sign-in that can't be renewed yet (waking from standby – the
    // sign-in library then pauses for a minute): keep trying, quietly, for about a minute and a
    // half (1, 2, 4, 8, 16, 30, 30 s) – the change stays on screen meanwhile.
    retry: (count, error) => count < 7 && isTransient(error),
    retryDelay: (count) => Math.min(30_000, 1000 * 2 ** count),
    onMutate: async (vars: TVars) => {
      await queryClient.cancelQueries({ queryKey });
      const snapshot: Snapshot = queryClient.getQueriesData({ queryKey });
      for (const [key, data] of snapshot) {
        if (data !== undefined) queryClient.setQueryData(key, update(data, vars, key));
      }
      return { snapshot };
    },
    onError: (error, _vars, context) => {
      restore(queryClient, context?.snapshot);
      toast.error(errorTitle, { description: describeError(error) });
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: [table] }) <= 1) {
        void queryClient.invalidateQueries({ queryKey });
        alsoInvalidate.forEach((key) => void queryClient.invalidateQueries({ queryKey: key }));
      }
    },
  });
}

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
