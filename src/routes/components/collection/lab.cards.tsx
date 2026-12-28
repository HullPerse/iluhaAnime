import { useCallback, useState } from "react";

import { useCell } from "@hullperse/hp_utils/react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import {
  CARD_RARITIES,
  getCardKindLabel,
  getCardRarityLabel,
  getCardVariantLabel,
  packLabelKey,
} from "@/config/cards/labels.config";
import {
  LAB_CARDS,
  LAB_GIFT,
  LAB_PACK,
  LAB_SHOP_PACKS,
  LAB_WALLET,
  LAB_SCALES,
  labCombinationCount,
} from "@/config/cards/lab.fixtures.config";
import { useI18n } from "@/hooks/i18n.hook";
import { settingsAtoms } from "@/store/settings.store";

import CardBack from "@/routes/components/collection/card.back.cards";
import CardFace from "@/routes/components/collection/card.face.cards";
import LabAnimeShelf from "@/routes/components/collection/lab.anime.shelf.cards";
import LabBinderPage from "@/routes/components/collection/lab.binder.page.cards";
import LabMatrix from "@/routes/components/collection/lab.matrix.cards";
import LabPack from "@/routes/components/collection/lab.pack.cards";
import LabSection from "@/routes/components/collection/lab.section.cards";
import LabStudioSection from "@/routes/components/collection/lab.studio.section.cards";
import ShopPack from "@/routes/components/collection/shop.pack.cards";

function CardsLab() {
  const { t } = useI18n();
  const enableAnimations = useCell(settingsAtoms.enableAnimations);
  const [wallet, setWallet] = useState<number>(LAB_WALLET);
  const [notice, setNotice] = useState<string>("");
  const [dustOpen, setDustOpen] = useState<boolean>(false);
  const [giftOpen, setGiftOpen] = useState<boolean>(false);

  const handleSetDustOpen = useCallback<() => void>(() => setDustOpen(true), [setDustOpen]);
  const handleSetGiftOpen = useCallback<() => void>(() => setGiftOpen(true), [setGiftOpen]);
  const handleClose = useCallback<() => void>(() => setDustOpen(false), [setDustOpen]);
  const handleClick = useCallback<() => void>(() => setDustOpen(false), [setDustOpen]);
  const handleButtonClick = useCallback<() => void>(() => {
    setDustOpen(false);
    setNotice(`Разбор: +${LAB_GIFT.value} (демо).`);
  }, [setDustOpen, setNotice]);
  const handleModalClose = useCallback<() => void>(() => setGiftOpen(false), [setGiftOpen]);

  return (
    <main className="bg-background text-text min-h-screen w-full p-2">
      <renderParts.part1 enableAnimations={enableAnimations} />

      <renderParts.part2
        t={t}
        wallet={wallet}
        notice={notice}
        setWallet={setWallet}
        setNotice={setNotice}
        handleSetDustOpen={handleSetDustOpen}
        handleSetGiftOpen={handleSetGiftOpen}
      />

      <renderParts.part3
        dustOpen={dustOpen}
        handleClose={handleClose}
        handleClick={handleClick}
        handleButtonClick={handleButtonClick}
        giftOpen={giftOpen}
        handleModalClose={handleModalClose}
        t={t}
        setGiftOpen={setGiftOpen}
      />
    </main>
  );
}

export default CardsLab;

const renderParts = { part1: renderPart1, part2: renderPart2, part3: renderPart3 };

function renderPart1({ enableAnimations }: { enableAnimations: boolean }) {
  return (
    <>
      <header className="windows95-active-border bg-secondary flex flex-wrap items-center gap-2 px-2 py-1">
        <h1 className="windows95-text text-title-text m-0 text-base font-bold">
          Лаборатория карточек
        </h1>
        <span className="windows95-text">
          {labCombinationCount()} комбинаций, 5 типов × 5 редкостей × 3 варианта
        </span>
        <span
          className={
            enableAnimations
              ? "windows95-text text-success ml-auto"
              : "windows95-text text-hint ml-auto"
          }
        >
          Анимации: {enableAnimations ? "включены" : "выключены"}
        </span>
      </header>
      <p className="windows95-text text-hint mt-1 mb-2">
        Маршрут для разработки. Данные из фикстур.
      </p>
    </>
  );
}

function renderPart2({
  t,
  wallet,
  notice,
  setWallet,
  setNotice,
  handleSetDustOpen,
  handleSetGiftOpen,
}: {
  t: ReturnType<typeof useI18n>["t"];
  wallet: number;
  notice: string;
  setWallet: React.Dispatch<React.SetStateAction<number>>;
  setNotice: React.Dispatch<React.SetStateAction<string>>;
  handleSetDustOpen: () => void;
  handleSetGiftOpen: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <LabSection id="lab-matrix" title="Матрица карточек">
        <LabMatrix cards={LAB_CARDS} />
      </LabSection>

      <LabSection id="lab-scale" title="Масштаб и рубашки">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start gap-3">
            {LAB_SCALES.map((scale) => (
              <figure key={scale.label} className="m-0 flex flex-col gap-1">
                <div style={{ width: scale.width }}>
                  <CardFace card={LAB_GIFT} />
                </div>
                <figcaption className="windows95-text text-hint">{scale.label}</figcaption>
              </figure>
            ))}
          </div>
          <div className="flex flex-wrap items-start gap-2">
            {CARD_RARITIES.map((rarity) => (
              <figure key={rarity} className="m-0 flex w-20 flex-col gap-1">
                <CardBack rarity={rarity} />
                <figcaption className="windows95-text text-hint">
                  {t(getCardRarityLabel(rarity))}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </LabSection>

      <LabSection id="lab-pack" title="Пак и раскрытие">
        <LabPack cards={LAB_PACK} />
      </LabSection>

      <LabSection id="lab-binder" title="Биндер">
        <LabBinderPage />
      </LabSection>

      <LabSection id="lab-shelf" title="Полка аниме">
        <LabAnimeShelf />
      </LabSection>

      <LabSection id="lab-studio" title="Коллаж студии">
        <LabStudioSection />
      </LabSection>

      <LabSection id="lab-shop" title="Магазин" hint="Демо-кошелёк без покупок">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="windows95-text font-bold">
              Кошелёк: <span className="tabular-nums">{wallet}</span>
            </span>
          </div>
          {notice !== "" && (
            <p className="windows95-text text-success m-0" role="status">
              {notice}
            </p>
          )}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] items-start gap-2">
            {LAB_SHOP_PACKS.map((pack) => (
              <ShopPack
                key={pack.packKind}
                pack={pack}
                wallet={wallet}
                buying={false}
                onBuy={() => {
                  setWallet((value) => Math.max(0, value - pack.price));
                  setNotice(`${t(packLabelKey(pack.packKind))}: покупка демонстрационная.`);
                }}
              />
            ))}
          </div>
        </div>
      </LabSection>

      <LabSection id="lab-dialogs" title="Диалоги">
        <div className="flex flex-wrap items-start gap-2">
          <div className="windows95-border bg-field flex min-w-60 flex-1 flex-col gap-2 p-2">
            <h3 className="windows95-text m-0 font-bold">Разбор карточки</h3>
            <p className="windows95-text text-hint m-0">
              Диалог показывает ценность и подтверждение. В лаборатории карточка не удаляется.
            </p>
            <Button className="h-6 self-start px-2 text-xs" onClick={handleSetDustOpen}>
              Открыть разбор
            </Button>
          </div>
          <div className="windows95-border bg-field flex min-w-60 flex-1 flex-col gap-2 p-2">
            <h3 className="windows95-text m-0 font-bold">Подарок</h3>
            <Button className="h-6 self-start px-2 text-xs" onClick={handleSetGiftOpen}>
              Открыть подарок
            </Button>
          </div>
        </div>
      </LabSection>
    </div>
  );
}

function renderPart3({
  dustOpen,
  handleClose,
  handleClick,
  handleButtonClick,
  giftOpen,
  handleModalClose,
  t,
  setGiftOpen,
}: {
  dustOpen: boolean;
  handleClose: () => void;
  handleClick: () => void;
  handleButtonClick: () => void;
  giftOpen: boolean;
  handleModalClose: () => void;
  t: ReturnType<typeof useI18n>["t"];
  setGiftOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <>
      {dustOpen && (
        <Modal header="Разбор карточки" onClose={handleClose} className="w-96">
          <div className="flex w-full gap-3">
            <div className="w-28 shrink-0">
              <CardFace card={LAB_GIFT} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <p className="windows95-text m-0 font-bold">{LAB_GIFT.title}</p>
              <p className="windows95-text text-hint m-0">
                Разбор вернёт {LAB_GIFT.value} чубриков. Это демонстрация, карточка останется в
                коллекции.
              </p>
              <div className="flex justify-end gap-1">
                <Button className="h-6 px-2 text-xs" onClick={handleClick}>
                  Отмена
                </Button>
                <Button className="h-6 px-2 text-xs" onClick={handleButtonClick}>
                  Разобрать
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {giftOpen && (
        <Modal header="Подарок" onClose={handleModalClose} className="w-96">
          <div className="flex w-full gap-3">
            <div className="w-28 shrink-0">
              <CardFace card={LAB_GIFT} tilt="full" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <p className="windows95-text m-0 font-bold">{LAB_GIFT.title}</p>
              <p className="windows95-text text-hint m-0">
                {t(getCardKindLabel(LAB_GIFT.kind))}, {t(getCardRarityLabel(LAB_GIFT.rarity))},{" "}
                {t(getCardVariantLabel(LAB_GIFT.variant))}
              </p>
              <p className="windows95-text m-0">
                Источник: <strong>Подарок</strong>
              </p>
              <p className="windows95-text m-0">
                Ценность: <strong>{LAB_GIFT.value}</strong>
              </p>
              <div className="flex justify-end">
                <Button className="h-6 px-2 text-xs" onClick={() => setGiftOpen(false)}>
                  Закрыть
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
