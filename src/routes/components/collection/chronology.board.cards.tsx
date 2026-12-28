import {
  DndContext,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { ArrowRight, X } from "lucide-react";
import { cn } from "cn";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button.component";
import { useChronologyCovers, useChronologyMoves } from "@/hooks/daily/queries.hook";
import { useDailyRewardNotice } from "@/hooks/daily/reward.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import ChronologyCard from "@/routes/components/collection/chronology.card.cards";
import ChronologyDrop from "@/routes/components/collection/chronology.drop.cards";
import DailyHistoryJournal from "@/routes/components/collection/daily.history.cards";
import type { DailyChronologyCard, DailyChronologyView } from "@/types/api/daily";

const SLOT_IDS = ["slot-1", "slot-2", "slot-3", "slot-4", "slot-5"];

const BANK_ID = "chronology-bank";

function placeCard(slots: (number | null)[], id: number, destination: string) {
  const from = slots.indexOf(id);
  const to = SLOT_IDS.indexOf(destination);

  if (from === to || (to === -1 && destination !== BANK_ID)) return slots;
  const next = [...slots];

  if (from !== -1) next[from] = slots[to] ?? null;

  if (to !== -1) next[to] = id;

  return next;
}

export function ChronologyBoard({ day, view }: { day: string; view: DailyChronologyView }) {
  const { t } = useI18n();
  const { cards, slots, result } = view;
  const coverIds = cards.map(({ id }) => id);
  const covers = useChronologyCovers(coverIds);
  const { draft, save, submit, submitting } = useChronologyMoves(day);
  const [selected, setSelected] = useState<number | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const slotIds = new Set(slots);
  const bank = cards.filter(({ id }) => !slotIds.has(id));
  const locked = result !== null || submitting;
  const won = result?.correct === cards.length;
  useDailyRewardNotice(result, t);

  function handlePlace(id: number, destination: string) {
    if (locked) return;

    submit.reset();
    save((current) => placeCard(current, id, destination));
    setSelected(null);
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (typeof active.id === "number" && typeof over?.id === "string") {
      handlePlace(active.id, over.id);
    }
  }

  function renderCard(item: DailyChronologyCard, slot?: string) {
    return (
      <ChronologyCard
        {...item}
        poster={covers.data?.[String(item.id)]}
        locked={locked}
        inBank={slot === undefined}
        selected={selected === item.id}
        onSelect={() => {
          if (selected !== null && selected !== item.id && slot) handlePlace(selected, slot);
          else setSelected((previous) => (previous === item.id ? null : item.id));
        }}
      />
    );
  }

  const handleSetSelected = useCallback<() => void>(() => setSelected(null), [setSelected]);
  const handleMutate = useCallback<() => void>(() => submit.mutate(slots), [submit, slots]);
  const handleSave = useCallback<() => void>(() => save(), [save]);
  const handleIgnore = useCallback<() => void>(() => ignore(covers.refetch()), [covers]);

  return (
    <div className="chronology-scroll">
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragEnd={handleDragEnd}
        onDragStart={handleSetSelected}
      >
        <div className="chronology-board">
          <renderParts.part3
            t={t}
            cards={cards}
            slots={slots}
            result={result}
            locked={locked}
            renderCard={renderCard}
            selected={selected}
            handlePlace={handlePlace}
            won={won}
            bank={bank}
            submitting={submitting}
            handleMutate={handleMutate}
            submit={submit}
            draft={draft}
            handleSave={handleSave}
            covers={covers}
            handleIgnore={handleIgnore}
          />
          <renderParts.part4 result={result} won={won} t={t} cards={cards} day={day} />
        </div>
      </DndContext>
    </div>
  );
}

const renderParts = {
  part1: renderPart1,
  part2: renderPart2,
  part3: renderPart3,
  part4: renderPart4,
};

function renderPart1({
  t,
  cards,
  slots,
  result,
  locked,
  renderCard,
  selected,
  handlePlace,
  won,
  bank,
  submitting,
  handleMutate,
}: {
  t: ReturnType<typeof useI18n>["t"];
  cards: import("@/types/api/daily").DailyChronologyCard[];
  slots: (number | null)[];
  result: { correct: number; correctOrder: number[]; rewardPackId: string | null } | null;
  locked: boolean;
  renderCard: (
    item: import("@/types/api/daily").DailyChronologyCard,
    slot?: string,
  ) => React.JSX.Element;
  selected: number | null;
  handlePlace: (id: number, destination: string) => void;
  won: boolean;
  bank: import("@/types/api/daily").DailyChronologyCard[];
  submitting: boolean;
  handleMutate: () => void;
}) {
  return (
    <>
      <div className="chronology-direction" aria-hidden>
        <span>{t("collection.game.chronology.earliest")}</span>
        <span className="chronology-direction-line" />
        <ArrowRight className="size-4 shrink-0" />
        <span>{t("collection.game.chronology.latest")}</span>
      </div>
      <ol className="chronology-grid" aria-label={t("collection.game.chronology.list")}>
        {SLOT_IDS.map((slot, index) => {
          const item = cards.find(({ id }) => id === slots[index]);
          const verdict =
            item?.id === result?.correctOrder[index] ? "chronology-correct" : "chronology-wrong";

          return (
            <li key={slot}>
              <ChronologyDrop
                id={slot}
                disabled={locked}
                className={cn("chronology-slot windows95-border", result && verdict)}
              >
                {item ? (
                  <>
                    <span className="chronology-slot-index" aria-hidden>
                      {index + 1}
                    </span>
                    {renderCard(item, slot)}
                  </>
                ) : (
                  <Button
                    variant="bare"
                    size="none"
                    className="chronology-empty"
                    aria-label={t("collection.game.chronology.slot", { n: index + 1 })}
                    onClick={() => {
                      if (selected !== null) handlePlace(selected, slot);
                    }}
                  >
                    {index + 1}
                  </Button>
                )}
                {item && !locked && (
                  <Button
                    size="icon"
                    className="chronology-return"
                    aria-label={t("collection.game.chronology.return", {
                      title: item.title,
                    })}
                    onClick={() => handlePlace(item.id, BANK_ID)}
                  >
                    <X className="size-3" aria-hidden />
                  </Button>
                )}
              </ChronologyDrop>
              {result && item && (
                <strong
                  className="chronology-year"
                  aria-label={t(
                    verdict === "chronology-correct"
                      ? "collection.game.chronology.placementCorrect"
                      : "collection.game.chronology.placementWrong",
                    { year: item.year ?? "" },
                  )}
                >
                  {item.year}
                </strong>
              )}
            </li>
          );
        })}
      </ol>
      <div className="chronology-actions">
        {result ? (
          <>
            <p className="windows95-text mr-auto" role="status">
              {t(
                won ? "collection.game.chronology.correct" : "collection.game.chronology.incorrect",
              )}
            </p>
            <strong>{t("collection.game.chronology.score", { count: result.correct })}</strong>
            {result.rewardPackId && <span>{t("collection.game.characters.reward")}</span>}
          </>
        ) : (
          <Button disabled={bank.length > 0} loading={submitting} onClick={handleMutate}>
            {t("collection.game.chronology.check")}
          </Button>
        )}
      </div>
    </>
  );
}

function renderPart2({
  result,
  submit,
  t,
  draft,
  handleSave,
}: {
  result: { correct: number; correctOrder: number[]; rewardPackId: string | null } | null;
  submit: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    import("@/types/api/daily").DailyChronologyView,
    Error,
    (number | null)[],
    unknown
  >;
  t: ReturnType<typeof useI18n>["t"];
  draft: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    import("@/types/api/daily").DailyChronologyView | null,
    Error,
    (number | null)[],
    unknown
  >;
  handleSave: () => void;
}) {
  return (
    <>
      {!result && submit.isError && (
        <p className="daily-form-error" role="alert">
          {t("collection.game.chronology.submitError")}
        </p>
      )}
      {!result && !submit.isError && draft.isError && (
        <div className="chronology-actions" role="alert">
          <span>{t("collection.game.chronology.saveError")}</span>
          <Button onClick={handleSave}>{t("collection.retry")}</Button>
        </div>
      )}
    </>
  );
}

function renderPart3({
  t,
  cards,
  slots,
  result,
  locked,
  renderCard,
  selected,
  handlePlace,
  won,
  bank,
  submitting,
  handleMutate,
  submit,
  draft,
  handleSave,
  covers,
  handleIgnore,
}: {
  t: ReturnType<typeof useI18n>["t"];
  cards: import("@/types/api/daily").DailyChronologyCard[];
  slots: (number | null)[];
  result: { correct: number; correctOrder: number[]; rewardPackId: string | null } | null;
  locked: boolean;
  renderCard: (
    item: import("@/types/api/daily").DailyChronologyCard,
    slot?: string,
  ) => React.JSX.Element;
  selected: number | null;
  handlePlace: (id: number, destination: string) => void;
  won: boolean;
  bank: import("@/types/api/daily").DailyChronologyCard[];
  submitting: boolean;
  handleMutate: () => void;
  submit: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    import("@/types/api/daily").DailyChronologyView,
    Error,
    (number | null)[],
    unknown
  >;
  draft: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseMutationResult<
    import("@/types/api/daily").DailyChronologyView | null,
    Error,
    (number | null)[],
    unknown
  >;
  handleSave: () => void;
  covers: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    Record<string, string>,
    Error
  >;
  handleIgnore: () => void;
}) {
  return (
    <>
      <section
        className="chronology-timeline windows95-active-border"
        aria-label={t("collection.game.chronology.list")}
      >
        <renderParts.part1
          t={t}
          cards={cards}
          slots={slots}
          result={result}
          locked={locked}
          renderCard={renderCard}
          selected={selected}
          handlePlace={handlePlace}
          won={won}
          bank={bank}
          submitting={submitting}
          handleMutate={handleMutate}
        />
        <renderParts.part2
          result={result}
          submit={submit}
          t={t}
          draft={draft}
          handleSave={handleSave}
        />
      </section>
      {!result && (
        <section
          className="chronology-bank windows95-active-border"
          aria-label={t("collection.game.chronology.bank")}
        >
          <ChronologyDrop id={BANK_ID} disabled={locked} className="chronology-bank-drop">
            <ul className="chronology-grid" aria-label={t("collection.game.chronology.bank")}>
              {bank.map((item) => (
                <li key={item.id}>{renderCard(item)}</li>
              ))}
            </ul>
          </ChronologyDrop>
          {covers.isError && (
            <div className="chronology-actions" role="alert">
              <span>{t("collection.game.chronology.coversError")}</span>
              <Button onClick={handleIgnore}>{t("collection.retry")}</Button>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function renderPart4({
  result,
  won,
  t,
  cards,
  day,
}: {
  result: { correct: number; correctOrder: number[]; rewardPackId: string | null } | null;
  won: boolean;
  t: ReturnType<typeof useI18n>["t"];
  cards: import("@/types/api/daily").DailyChronologyCard[];
  day: string;
}) {
  return (
    <>
      {result && !won && (
        <section className="chronology-bank windows95-active-border">
          <h3>{t("collection.game.chronology.correct")}</h3>
          <ol className="chronology-grid chronology-solution">
            {result.correctOrder.map((id) => {
              const item = cards.find((card) => card.id === id);

              return (
                item && (
                  <li key={id}>
                    <strong>{item.year}</strong> {item.title}
                  </li>
                )
              );
            })}
          </ol>
        </section>
      )}
      {result && <DailyHistoryJournal day={day} mode="chronology" />}
    </>
  );
}
