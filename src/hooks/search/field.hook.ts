import { useCallback, useMemo } from "react";
import type { ChangeEvent } from "react";

import { useAutocomplete } from "@/hooks/search/autocomplete.hook";
import { useSpellCheck, useSpellCorrections } from "@/hooks/search/spellcheck.hook";
import { useCell } from "@hullperse/hp_utils/react";
import { enterSubmit } from "@/lib/ui/keyboard.utils";
import {
  addSearchQuery as addQuery,
  addSpellWord,
  recordSearchSuggest as recordSuggestion,
  recordSuggestionSkip as recSuggestIgnored,
  removeSearchQuery as removeQuery,
  searchAtoms,
} from "@/store/search.store";
import { settingsAtoms } from "@/store/settings.store";
import type { SearchField, SearchFieldParams } from "@/types/search/search";
import type { CorrectionReason } from "@/types/search/search";

export function useSearchField(params: SearchFieldParams): SearchField {
  const {
    scope,
    query,
    setQuery,
    onSubmit,
    submitOnSelect,
    historyScope,
    history,
    queryStats,
    suggestions,
    inlineCompletion,
    deferredQuery,
    learningScope,
    recordSelect,
    spellCheck,
    spellCorrections,
    handleSpellFix,
    handleAddWord,
    handleApplySpellFixAt,
    handleRecordIgnore,
    handleRemoveQuery,
  } = useLogicPart1({ params });

  const handleSubmit = useCallback<() => void>(() => {
    const trimmed = query.trim();

    if (!trimmed) return;

    const condition =
      inlineCompletion && trimmed.toLocaleLowerCase() !== inlineCompletion.toLocaleLowerCase();

    if (condition) {
      handleRecordIgnore(inlineCompletion);
    }

    addQuery(trimmed, historyScope ?? scope);
    onSubmit?.(trimmed);
  }, [query, inlineCompletion, handleRecordIgnore, historyScope, scope, onSubmit]);

  const handleSelect = useCallback<(value: string) => void>(
    (value: string) => {
      recordSelect(value);
      setQuery(value);

      if (submitOnSelect) {
        const trimmed = value.trim();

        if (!trimmed) return;

        addQuery(trimmed, historyScope ?? scope);
        onSubmit?.(trimmed);
      }
    },
    [recordSelect, setQuery, submitOnSelect, historyScope, scope, onSubmit],
  );

  const handleAcceptFinish = useCallback<(value: string) => void>(
    (value: string) => {
      recordSelect(value);
      setQuery(value);
    },
    [recordSelect, setQuery],
  );

  const handleDismissFinish = useCallback<() => void>(() => {
    if (inlineCompletion) handleRecordIgnore(inlineCompletion);
  }, [inlineCompletion, handleRecordIgnore]);

  const handleChange = useCallback<(event: ChangeEvent<HTMLInputElement>) => void>(
    (event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value),
    [setQuery],
  );
  const handleKeyDown = useMemo<(event: import("react").KeyboardEvent) => void>(
    () => enterSubmit(handleSubmit),
    [handleSubmit],
  );

  const inputProps = useMemo<SearchField["inputProps"]>(
    () => ({
      value: query,
      completion: inlineCompletion,
      suggestions,
      history,
      spellCheck,
      spellCorrections,
      onApplySpellCorrection: handleSpellFix,
      onApplySpellCorrectionAt: handleApplySpellFixAt,
      onAddWordToDictionary: handleAddWord,
      historyStats: queryStats,
      historyScope: learningScope,
      onChange: handleChange,
      onAcceptCompletion: handleAcceptFinish,
      onDismissCompletion: handleDismissFinish,
      onSelectSuggestion: handleSelect,
      onRemoveHistory: handleRemoveQuery,
      onKeyDown: handleKeyDown,
    }),
    [
      query,
      inlineCompletion,
      suggestions,
      history,
      queryStats,
      learningScope,
      spellCheck,
      spellCorrections,
      handleSpellFix,
      handleApplySpellFixAt,
      handleAddWord,
      handleChange,
      handleAcceptFinish,
      handleDismissFinish,
      handleSelect,
      handleRemoveQuery,
      handleKeyDown,
    ],
  );

  return useMemo<SearchField>(
    () => ({
      suggestions,
      inlineCompletion,
      deferredQuery,
      history,
      removeQuery: handleRemoveQuery,
      recordSuggestion: recordSelect,
      recordSuggestionIgnored: handleRecordIgnore,
      spellCheck,
      spellCorrections,
      applySpellCorrection: handleSpellFix,
      applySpellCorrectionAt: handleApplySpellFixAt,
      addWordToDictionary: handleAddWord,
      addQuery,
      handleSubmit,
      handleSelect,
      handleAcceptCompletion: handleAcceptFinish,
      handleDismissCompletion: handleDismissFinish,
      inputProps,
    }),
    [
      suggestions,
      inlineCompletion,
      deferredQuery,
      history,
      handleRemoveQuery,
      recordSelect,
      handleRecordIgnore,
      spellCheck,
      spellCorrections,
      handleSpellFix,
      handleApplySpellFixAt,
      handleAddWord,
      handleSubmit,
      handleSelect,
      handleAcceptFinish,
      handleDismissFinish,
      inputProps,
    ],
  );
}

function useLogicPart1({ params }: { params: import("@/types/search/search").SearchFieldParams }) {
  const {
    scope,
    query,
    setQuery,
    history: historyParam,
    queryStats: queryStatsParam,
    suggestionStats: suggestionStatsParam,
    animeIndex: animeIndexParam,
    animeProfileId: animeProfileIdParam,
    anilistBoost,
    extraValues,
    collectionItems,
    collectionBoost,
    limit = 8,
    onSubmit,
    submitOnSelect = false,
    historyScope,
  } = params;

  const storeHistory = useCell(searchAtoms.history);
  const storeQueryStats = useCell(searchAtoms.queryStats);
  const storeSuggestionStats = useCell(searchAtoms.suggestionStats);
  const storeAnimeIndex = useCell(searchAtoms.animeIndex);
  const storeAnimeProfileId = useCell(searchAtoms.animeProfileId);
  const anilistSuggestBoost = useCell(settingsAtoms.anilistSuggestionBoost);

  const history = historyParam ?? storeHistory;
  const queryStats = queryStatsParam ?? storeQueryStats;
  const suggestionStats = suggestionStatsParam ?? storeSuggestionStats;
  const animeIndex = animeIndexParam ?? storeAnimeIndex;
  const animeProfileId = animeProfileIdParam ?? storeAnimeProfileId;
  const boost = anilistBoost ?? anilistSuggestBoost;

  const { suggestions, inlineCompletion, deferredQuery } = useAutocomplete({
    query,
    scope,
    history,
    queryStats,
    suggestionStats,
    animeIndex,
    animeProfileId,
    anilistBoost: boost,
    extraValues,
    collectionItems,
    collectionBoost,
    limit,
  });

  const learningScope = historyScope ?? scope;

  const recordSelect = useCallback<(value: string, reason?: CorrectionReason) => void>(
    (value: string, reason?: CorrectionReason) => recordSuggestion(value, learningScope, reason),
    [learningScope],
  );

  const spellCheck = useSpellCheck(query, { history, animeIndex, extraValues });
  const spellCorrections = useSpellCorrections(query, { history, animeIndex, extraValues });
  const handleSpellFix = useCallback<(spanIndex?: number) => void>(
    (spanIndex?: number) => {
      if (!spellCheck) return;
      const span = spanIndex == null ? undefined : spellCheck.spans?.[spanIndex];

      if (!span) {
        setQuery(spellCheck.correction);
        recordSelect(spellCheck.correction, spellCheck.reason);

        return;
      }

      const next = query.slice(0, span.start) + span.corrected + query.slice(span.end);
      setQuery(next);
      recordSelect(next, spellCheck.reason);
    },
    [spellCheck, setQuery, query, recordSelect],
  );
  const handleAddWord = useCallback<(spanIndex?: number) => void>(
    (spanIndex?: number) => {
      if (!spellCheck) return;
      const word =
        spanIndex == null
          ? spellCheck.word
          : (spellCheck.spans?.[spanIndex]?.word ?? spellCheck.word);
      addSpellWord(word);
    },
    [spellCheck],
  );

  const handleApplySpellFixAt = useCallback<(correction: string) => void>(
    (correction: string) => {
      const trimmed = correction.trim();

      if (!trimmed) return;
      recordSelect(trimmed, trimmed === spellCheck?.correction ? spellCheck.reason : undefined);
      setQuery(trimmed);
    },
    [recordSelect, setQuery, spellCheck],
  );
  const handleRecordIgnore = useCallback<(value: string) => void>(
    (value: string) => recSuggestIgnored(value, learningScope),
    [learningScope],
  );
  const handleRemoveQuery = useCallback<(value: string) => void>(
    (value: string) => removeQuery(value, learningScope),
    [learningScope],
  );

  return {
    scope,
    query,
    setQuery,
    onSubmit,
    submitOnSelect,
    historyScope,
    history,
    queryStats,
    suggestions,
    inlineCompletion,
    deferredQuery,
    learningScope,
    recordSelect,
    spellCheck,
    spellCorrections,
    handleSpellFix,
    handleAddWord,
    handleApplySpellFixAt,
    handleRecordIgnore,
    handleRemoveQuery,
  };
}
