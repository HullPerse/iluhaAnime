import type { usePlayerFileSelect } from "@/hooks/player/file.selection.hook";

export type FileSelectionRow = ReturnType<ReturnType<typeof usePlayerFileSelect>["row"]>;
