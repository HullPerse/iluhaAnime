import { Wand2 } from "lucide-react";

import { Button } from "@/components/ui/button.component";
import {
  useUpscalePanel,
  useUpscaleSetup,
  useUpscaleStart,
  useUpscaleState,
} from "@/hooks/player/upscale/modal.hook";
import UpscaleModal from "@/routes/components/player/upscale/modal/content.upscale";

function UpscalePlayer({
  filePath,
  onDone,
  exists = true,
}: {
  filePath: string;
  onDone?: () => void;
  exists?: boolean;
}) {
  const state = useUpscaleState({ filePath });
  const setup = useUpscaleSetup(state, onDone);
  const start = useUpscaleStart(state, setup.resetState);
  const panel = useUpscalePanel(state, setup.resetState);

  return (
    <>
      <Button
        size="icon"
        className="h-4 w-4"
        onClick={panel.handleClick}
        hint={state.isInQueue ? state.t("player.upscale.in.queue") : state.upscaleTitle}
        disabled={!exists || state.isInQueue}
      >
        <Wand2 className="size-3" />
      </Button>

      <UpscaleModal state={state} setup={setup} start={start} panel={panel} />
    </>
  );
}

export default UpscalePlayer;
