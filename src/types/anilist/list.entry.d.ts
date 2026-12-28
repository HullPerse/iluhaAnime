import type { EntryListInfo } from "@/types/anilist/entries";

export type ListEntryDraft = Pick<
  EntryListInfo,
  | "progress"
  | "score"
  | "list_status"
  | "notes"
  | "repeat"
  | "private"
  | "hidden_from_status_lists"
  | "custom_lists"
> &
  Partial<Pick<EntryListInfo, "started_at" | "completed_at">>;
