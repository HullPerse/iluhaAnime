import { X } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import ImageComponent from "@/components/ui/image.component";
import type { useI18n } from "@/hooks/i18n.hook";
import type { SearchQueryController } from "@/types/search/search";
import SearchAuthButtons from "@/routes/components/search/auth.search";

function SearchTitlebar({
  t,
  controller,
}: {
  t: ReturnType<typeof useI18n>["t"];
  controller: SearchQueryController;
}) {
  return (
    <section className="ui-titlebar w-full justify-between">
      <div className="flex min-w-0 flex-row items-center gap-1">
        <ImageComponent src="/images/w98_search_directory.ico" alt="" className="size-4 shrink-0" />
        <span className="windows95-text text-title-text line-clamp-1 font-bold">
          {t("search.title")}
        </span>
      </div>
      <div className="flex shrink-0 flex-row items-center gap-0.5">
        <SearchAuthButtons
          source={controller.source}
          rutrackerAuth={controller.rutrackerAuth}
          nekobtAuth={controller.nekobtAuth}
          eraiAuth={controller.eraiAuth}
          onLoginOpen={() => controller.setShowLogin(true)}
          onApiModalOpen={() => controller.setShowApiModal(true)}
          onEraiLoginOpen={() => controller.setShowEraiLogin(true)}
          onLogout={controller.handleLogout}
          onNekoBtLogout={controller.handleNekoBtLogout}
          onEraiLogout={controller.handleEraiLogout}
          layout="titlebar"
        />

        <Button
          variant="default"
          size="icon"
          className="size-4"
          hint={t("search.find.reset")}
          onClick={controller.resetSearch}
          disabled={
            controller.submittedQuery === "" &&
            controller.searchParams === "" &&
            controller.selectedTorrent === null
          }
        >
          <X className="size-3" />
        </Button>
      </div>
    </section>
  );
}

export default SearchTitlebar;
