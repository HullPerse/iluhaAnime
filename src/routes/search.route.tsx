import type { ReactElement } from "react";

import { createDispatch } from "@hullperse/hp_utils/match";

import { useResolvedHotkeys } from "@/hooks/hotkeys.hook";
import { focusMainSearch } from "@/lib/ui/focus.hotkeys.utils";
import { useCell } from "@hullperse/hp_utils/react";
import { settingsAtoms } from "@/store/settings.store";
import { SearchType } from "@/types/search/search";

import SearchDefault from "@/routes/components/search/default/index.search";
import SearchModern from "@/routes/components/search/modern/index.search";

const renderSearch = createDispatch<[], ReactElement, SearchType>()
  .cases({
    default: () => <SearchDefault />,
    modern: () => <SearchModern />,
  })
  .exhaustive();

function SearchRoute() {
  const searchType = useCell(settingsAtoms.searchType);
  useResolvedHotkeys<"focus-main">(
    [{ id: "focus-main", chord: "ctrl+KeyK", repeat: "once", keybindId: "focus.main" }],
    {
      onAction: () => focusMainSearch(),
    },
  );

  return renderSearch(searchType);
}

export default SearchRoute;
