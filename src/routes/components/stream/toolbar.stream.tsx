import type { StreamSourceId } from "@/types/player/stream";
import { Filter, LogIn, LogOut, RotateCw, Search, User, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { InlineAutoInput } from "@/components/shared/autocomplete/input.autocomplete";
import { ConfirmDialog } from "@/components/shared/confirm.component";
import { Button } from "@/components/ui/button.component";
import Select from "@/components/ui/select.component";
import { countActiveStreamFilters } from "@/config/player/stream.filters.config";
import { STREAM_SOURCES, streamSourceConfig } from "@/config/player/stream.sources.config";
import { useI18n } from "@/hooks/i18n.hook";
import { useSearchField } from "@/hooks/search/field.hook";
import { useAnimelibAccount } from "@/hooks/stream/animelib.account.hook";
import { useCell } from "@hullperse/hp_utils/react";
import {
  selectStreamSource,
  streamPage,
  streamQuery,
  streamSource,
  submitStreamSearch,
} from "@/store/stream.store";
import type { StreamCatalogFilters } from "@/types/player/stream";

const handleChange: (value: StreamSourceId) => void = (value) => selectStreamSource(value);

function StreamToolbar({
  isFetching,
  filters,
  onRefetch,
  onFiltersOpen,
}: {
  isFetching: boolean;
  filters: StreamCatalogFilters;
  onRefetch: () => void;
  onFiltersOpen: () => void;
}) {
  const { t } = useI18n();
  const query = useCell(streamQuery);
  const page = useCell(streamPage);
  const source = useCell(streamSource);
  const sourceConfig = streamSourceConfig(source);
  const { account, waiting, error: loginError, login, logout } = useAnimelibAccount();
  const [text, setText] = useState<string>(query);
  const [logoutOpen, setLogoutOpen] = useState<boolean>(false);

  useEffect(() => {
    setText(query);
  }, [query]);

  const field = useSearchField({
    scope: "stream",
    query: text,
    setQuery: setText,
    onSubmit: submitStreamSearch,
    submitOnSelect: true,
  });

  const clear = () => {
    setText("");
    submitStreamSearch("");
  };

  const activeFilters = countActiveStreamFilters(filters);
  const accountLabel = account?.login ?? t("stream.account.title");

  const handleSetLogoutOpen = useCallback<() => void>(() => setLogoutOpen(true), [setLogoutOpen]);
  const handleClick = useCallback<() => Promise<void>>(async () => {
    const signedIn = await login();

    if (signedIn) onRefetch();
  }, [login, onRefetch]);
  const handleConfirm = useCallback<() => Promise<void>>(async () => {
    setLogoutOpen(false);
    const signedOut = await logout();

    if (signedOut) onRefetch();
  }, [setLogoutOpen, logout, onRefetch]);
  const handleCancel = useCallback<() => void>(() => setLogoutOpen(false), [setLogoutOpen]);
  const handleClose = useCallback<() => void>(() => setLogoutOpen(false), [setLogoutOpen]);

  return (
    <div className="ui-toolbar ui-panel w-full flex-row">
      <Select
        className="w-28"
        value={source}
        onChange={handleChange}
        options={STREAM_SOURCES.map((entry) => ({ value: entry.id, label: entry.name }))}
      />

      <InlineAutoInput
        data-main-search
        placeholder={t(sourceConfig.searchPlaceholder)}
        aria-label={t(sourceConfig.searchPlaceholder)}
        className="h-9 font-bold"
        {...field.inputProps}
      />

      <Button
        size="icon"
        hint={t("stream.search")}
        onClick={field.handleSubmit}
        disabled={text.trim().length === 0}
      >
        <Search className="size-4" />
      </Button>
      <Button
        size="icon"
        hint={t("stream.clear")}
        onClick={clear}
        disabled={text.length === 0 && query.length === 0 && page === 1}
      >
        <X className="size-4" />
      </Button>

      {sourceConfig.supportsFilters && (
        <>
          <span className="ui-toolbar-separator" aria-hidden />
          <Button
            size="icon"
            className="relative"
            hint={t("stream.filters.button")}
            onClick={onFiltersOpen}
          >
            <Filter className="size-4" />
            {activeFilters > 0 && (
              <span className="bg-secondary text-title-text absolute -top-1 -right-1 flex size-3 items-center justify-center text-xs">
                {activeFilters}
              </span>
            )}
          </Button>
        </>
      )}

      <span className="ui-toolbar-separator" aria-hidden />
      <Button size="icon" hint={t("stream.refresh")} onClick={onRefetch} loading={isFetching}>
        <RotateCw className="size-4" />
      </Button>

      {sourceConfig.supportsAccount && (
        <>
          <span className="ui-toolbar-separator" aria-hidden />
          {account?.authorized ? (
            <Button
              variant="ghost"
              className="text-hint h-7 gap-1 px-1 text-xs"
              hint={t("stream.account.logout")}
              aria-label={`${t("stream.account.logout")}: ${accountLabel}`}
              onClick={handleSetLogoutOpen}
            >
              <User className="size-3.5" aria-hidden />
              {accountLabel}
              <LogOut className="size-3.5" aria-hidden />
            </Button>
          ) : (
            <Button
              hint={loginError ?? t("stream.login")}
              aria-label={t("stream.login")}
              onClick={handleClick}
              loading={waiting}
            >
              <LogIn className="size-4" aria-hidden />
              <span>{t("stream.login")}</span>
            </Button>
          )}
        </>
      )}

      {logoutOpen && (
        <ConfirmDialog
          open
          title={t("stream.account.logout.title")}
          message={t("stream.account.logout.message")}
          confirmLabel={t("stream.account.logout")}
          variant="destructive"
          onConfirm={handleConfirm}
          onCancel={handleCancel}
          onClose={handleClose}
        />
      )}
    </div>
  );
}

export default StreamToolbar;
