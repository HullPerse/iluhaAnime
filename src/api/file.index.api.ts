import { invokeTyped, invokeValidated } from "@/lib/core/system/invoke.utils";
import { FileEntryListSchema, FolderScanListSchema } from "@/schemas/file.index.schema";

export function searchIndexedFiles(query: string, extensions: string[], limit: number) {
  return invokeValidated("search_file_index", FileEntryListSchema, { query, extensions, limit });
}

export function scanIndexedFolders(
  paths: string[],
  extensions: string[],
  threads: number,
  merge = false,
) {
  return invokeValidated("scan_video_folders_indexed", FolderScanListSchema, {
    paths,
    extensions,
    threads,
    ...(merge ? { merge } : {}),
  });
}

export function removeIndexedFolder(root: string) {
  return invokeTyped("remove_file_index_root", { root });
}
