import Modal from "@/components/shared/modal.component";
import { getAnilistDetailWidthClass } from "@/config/anilist/detail.config";
import { useCell } from "@hullperse/hp_utils/react";
import { settingsAtoms } from "@/store/settings.store";
import type { AniDetailProps as DetailProps } from "@/types/anilist/anilist.ui";

import { AnimeDetailShell } from "./shell.detail";

function AniListDetailModal(props: DetailProps) {
  const detailWidth = useCell(settingsAtoms.animeDetailWidth);

  return (
    <AnimeDetailShell
      {...props}
      render={({ title, actions, onBack, body }) => (
        <Modal
          header={title}
          onClose={props.onClose}
          onBack={onBack}
          headerActions={actions}
          className={getAnilistDetailWidthClass(detailWidth)}
        >
          {body}
        </Modal>
      )}
    />
  );
}

export default AniListDetailModal;
