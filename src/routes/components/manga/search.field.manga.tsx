import type { SubmitEvent as ReactSubmitEvent } from "react";
import { useCallback } from "react";
import type { ReactNode } from "react";
import { Search } from "lucide-react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { Button } from "@/components/ui/button.component";
import { useI18n } from "@/hooks/i18n.hook";
import type { AutoInputProps } from "@/types/search/search";

export function MangaSearchField({
  onSearch,
  trailingAction,
  ...input
}: AutoInputProps & { onSearch: () => void; trailingAction?: ReactNode }) {
  const { t } = useI18n();

  const handleSubmit = useCallback<(event: ReactSubmitEvent<HTMLFormElement>) => void>(
    (event) => {
      event.preventDefault();
      onSearch();
    },
    [onSearch],
  );

  return (
    <form className="ui-toolbar ui-panel w-full flex-row" onSubmit={handleSubmit}>
      <InlineAutoInput {...input} className="h-9 font-bold" maxLength={150} />
      <span className="ui-toolbar-separator" aria-hidden />
      <Button type="submit" size="icon" hint={t("manga.search.submit")}>
        <Search className="size-4" />
      </Button>
      {trailingAction && <span className="ui-toolbar-separator" aria-hidden />}
      {trailingAction}
    </form>
  );
}
