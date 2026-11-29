"use client";

import type { Json } from "@/lib/database.types";
import type { SectionBlock } from "@/lib/sections";
import { createClient } from "@/lib/supabase/client";
import { nowIso, queryKeys, type SectionBlockRow, useAppQuery, useOptimisticMutation } from "./core";

/** Blocked sections inside apps (the launcher recognises and enforces them). */
export function useSectionBlocks(enabled = true) {
  return useAppQuery({
    queryKey: queryKeys.sectionBlocks,
    enabled,
    queryFn: async () => {
      const { data, error } = await createClient().from("section_blocks").select("*").order("created_at");
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

const toRow = (section: SectionBlock) => ({
  id: section.id,
  package: section.package,
  label: section.label,
  name: section.name,
  markers: section.markers as unknown as NonNullable<Json>,
  action: section.action,
  enabled: section.enabled,
});

/** Adds a section or saves a changed one. */
export function useSaveSectionBlock() {
  return useOptimisticMutation<SectionBlock>({
    table: "section_blocks",
    queryKey: queryKeys.sectionBlocks,
    errorTitle: "Couldn't save the blocked section",
    mutationFn: async (section) => {
      const { error } = await createClient().from("section_blocks").upsert(toRow(section));
      if (error) throw error;
    },
    update: (data, section) => {
      const list = (data ?? []) as SectionBlockRow[];
      const row = toRow(section);
      if (list.some((s) => s.id === section.id)) {
        return list.map((s) => (s.id === section.id ? { ...s, ...row, updated_at: nowIso() } : s));
      }
      return [...list, { ...row, user_id: "", created_at: nowIso(), updated_at: nowIso() }];
    },
  });
}

export function useDeleteSectionBlock() {
  return useOptimisticMutation<string>({
    table: "section_blocks",
    queryKey: queryKeys.sectionBlocks,
    errorTitle: "Couldn't delete the blocked section",
    mutationFn: async (id) => {
      const { error } = await createClient().from("section_blocks").delete().eq("id", id);
      if (error) throw error;
    },
    update: (data, id) => ((data ?? []) as SectionBlockRow[]).filter((s) => s.id !== id),
  });
}
