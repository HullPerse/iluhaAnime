import { ChevronDown, ChevronRight } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import { countFiles } from "@/lib/torrent/file.tree.utils";
import type { TorrentFileNode } from "@/types/torrent/file.tree";
import { TorrentFileLeaf } from "@/routes/components/search/default/details/torrent.file.leaf.details";

export function TorrentFolderNode({
  name,
  node,
  depth,
}: {
  name: string;
  node: TorrentFileNode;
  depth: number;
}) {
  const [open, setOpen] = useState<boolean>(true);
  const total = useMemo<number>(() => countFiles(node), [node]);

  const handleSetOpen = useCallback<() => void>(() => setOpen((value) => !value), [setOpen]);

  return (
    <div className="min-w-0">
      <Button
        variant="bare"
        size="none"
        className="windows95-text hover:bg-surface flex w-full cursor-pointer items-center gap-1 px-0.5 py-0.5 text-left select-none"
        style={{ paddingLeft: `${depth * 12 + 2}px` }}
        onClick={handleSetOpen}
        aria-expanded={open}
      >
        {open ? (
          <ChevronDown className="size-3 shrink-0" />
        ) : (
          <ChevronRight className="size-3 shrink-0" />
        )}
        <ImageComponent src="/images/w2k_folder_closed.ico" alt="" className="size-4 shrink-0" />
        <span className="truncate text-xs font-bold" title={name}>
          {name}
        </span>
        <span className="text-hint shrink-0 text-xs">({total})</span>
      </Button>
      {open && (
        <div>
          {[...node.folders.entries()].map(([childName, child]) => (
            <TorrentFolderNode key={childName} name={childName} node={child} depth={depth + 1} />
          ))}
          {node.files.map((file, index) => (
            <TorrentFileLeaf key={`${file.name}-${index}`} file={file} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}
