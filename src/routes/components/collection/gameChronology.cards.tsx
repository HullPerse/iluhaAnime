import {
  DndContext,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { cn } from "cn";
import { useState } from "react";

import { Button } from "@/components/ui/button.component";
import { TabLoader } from "@/components/shared/loader/tab.loader";
import {
  useChronologyCovers,
  useChronologyMoves,
  useDailyChronology,
} from "@/hooks/daily/queries.hook";
import { useDailyRewardNotice } from "@/hooks/daily/reward.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { ignore } from "@/lib/core/shared/promise.utils";
import ChronologyCard from "@/routes/components/collection/chronologyCard.cards";
import ChronologyDrop from "@/routes/components/collection/chronologyDrop.cards";
import DailyHistoryJournal from "@/routes/components/collection/dailyHistory.cards";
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

export default function GameChronology({ day, onClose }: { day: string; onClose: () => void }) {
  const { t } = useI18n();
  const game = useDailyChronology(day, true);

  return (
    <section className="daily-play">
      <header className="daily-stage-controls">
        <Button
          size="icon"
          variant="ghost"
          className="daily-play-back"
          aria-label={t("collection.game.back")}
          onClick={onClose}
        >
          <ArrowLeft className="size-4" aria-hidden />
        </Button>
        <h2 className="daily-round-label">{t("collection.game.mode.chronology")}</h2>
      </header>
      {game.isPending && <TabLoader />}
      {game.isError && !game.data && (
        <div className="daily-state-window" role="alert">
          <p>{t("collection.game.error")}</p>
          <Button onClick={() => ignore(game.refetch())}>{t("collection.retry")}</Button>
        </div>
      )}
      {game.data && <ChronologyBoard day={day} view={game.data} />}
    </section>
  );
}

function ChronologyBoard({ day, view }: { day: string; view: DailyChronologyView }) {
  const { t } = useI18n();
  const { cards, slots, result } = view;
  const coverIds = cards.map(({ id }) => id);
  const covers = useChronologyCovers(coverIds);
  const { draft, save, submit, submitting } = useChronologyMoves(day);
  const [selected, setSelected] = useState<number | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const bank = cards.filter(({ id }) => !slots.includes(id));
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
    if (typeof active.id === "number" && typeof over?.id === "string")
      handlePlace(active.id, over.id);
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

  return (
    <div className="chronology-scroll">
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
        onDragEnd={handleDragEnd}
        onDragStart={() => setSelected(null)}
      >
        <div className="chronology-board">
          <section
            className="chronology-timeline windows95-active-border"
            aria-label={t("collection.game.chronology.list")}
          >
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
                  item?.id === result?.correctOrder[index]
                    ? "chronology-correct"
                    : "chronology-wrong";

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
                          { year: item.year ?? "" }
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
                      won
                        ? "collection.game.chronology.correct"
                        : "collection.game.chronology.incorrect"
                    )}
                  </p>
                  <strong>
                    {t("collection.game.chronology.score", { count: result.correct })}
                  </strong>
                  {result.rewardPackId && <span>{t("collection.game.characters.reward")}</span>}
                </>
              ) : (
                <Button
                  disabled={bank.length > 0}
                  loading={submitting}
                  onClick={() => submit.mutate(slots)}
                >
                  {t("collection.game.chronology.check")}
                </Button>
              )}
            </div>
            {!result && submit.isError && (
              <p className="daily-form-error" role="alert">
                {t("collection.game.chronology.submitError")}
              </p>
            )}
            {!result && !submit.isError && draft.isError && (
              <div className="chronology-actions" role="alert">
                <span>{t("collection.game.chronology.saveError")}</span>
                <Button onClick={() => save()}>{t("collection.retry")}</Button>
              </div>
            )}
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
                  <Button onClick={() => ignore(covers.refetch())}>{t("collection.retry")}</Button>
                </div>
              )}
            </section>
          )}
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
        </div>
      </DndContext>
    </div>
  );
}
