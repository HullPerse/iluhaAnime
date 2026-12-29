import { isError } from "@hullperse/hp_utils/is";

import { SmallLoader } from "@/components/shared/loader/small.loader";
import { Button } from "@/components/ui/button.component";
import type { ScoresStatusProps } from "@/types/anilist/friend/scores";

export function ScoresStatus({ query, t }: ScoresStatusProps) {
  return (
    <>
      {query.isLoading && (
        <div className="flex justify-center p-4">
          <SmallLoader />
        </div>
      )}
      {!query.isLoading && query.isError && (
        <div className="flex flex-row items-center gap-1 p-1">
          <span className="windows95-text text-destructive min-w-0 flex-1 text-xs">
            {isError(query.error) ? query.error.message : String(query.error)}
          </span>
          <Button variant="link" onClick={() => query.refetch()}>
            {t("anilist.details.retry")}
          </Button>
        </div>
      )}
    </>
  );
}
