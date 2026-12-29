import type { RefObject } from "react";

import type { useSpellInteraction } from "@/hooks/search/spell.interaction.hook";
import type { AutoInputProps } from "@/types/search/search";

export interface InputHandlersOptions {
  backdropRef: RefObject<HTMLDivElement | null>;
  onScroll: AutoInputProps["onScroll"];
  props: Pick<AutoInputProps, "onClick" | "onContextMenu">;
  handleSpellClick: ReturnType<typeof useSpellInteraction>["handleSpellClick"];
  handleSpellCtxMenu: ReturnType<typeof useSpellInteraction>["handleSpellContextMenu"];
}
