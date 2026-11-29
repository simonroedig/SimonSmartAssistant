-- Blocked sections: markers may also be a visible label ("txt:Discover") – a section's
-- heading. Like the others it's a fixed word from the app's own layout, matched on the
-- phone; nothing from the screen is stored.

alter table public.section_blocks drop constraint section_blocks_markers_check;
alter table public.section_blocks add constraint section_blocks_markers_check check (
  jsonb_typeof(markers) = 'array'
  and jsonb_array_length(markers) between 1 and 60
  and octet_length(markers::text) <= 8000
  and not jsonb_path_exists(markers, '$[*] ? (@.type() != "string" || !(@ like_regex "^(id|sel|txt):.{1,120}$"))')
);
