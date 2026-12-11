import { Link } from "lucide-react";
import { useState } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { openPlayer } from "@/lib/player/playback.utils";
import { parseMediaUrl } from "@/lib/player/streamUrl.utils";
import { formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { ignore } from "@/lib/core/shared/promise.utils";

export default function OpenUrl() {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const open = async () => {
    const url = parseMediaUrl(value);

    if (!url) {
      setError(t("player.route.url.invalid"));

      return;
    }

    setOpening(true);
    setError(null);
    const [, failure] = await attempt(openPlayer([url]));
    setOpening(false);

    if (failure) setError(formatErrorDetail(failure));
    else {
      setVisible(false);
      setValue("");
    }
  };

  return (
    <>
      <Button
        onClick={() => {
          setError(null);
          setVisible(true);
        }}
      >
        <Link className="size-4" />
        {t("player.route.open.url")}
      </Button>
      {visible && (
        <Modal
          header={t("player.route.open.url")}
          width="xs"
          onClose={() => setVisible(false)}
          canClose={() => !opening}
        >
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();

              if (!opening) ignore(open());
            }}
          >
            <label className="flex flex-col gap-1">
              {t("player.route.url.label")}
              <Input
                autoFocus
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  setError(null);
                }}
                placeholder="https://"
                disabled={opening}
                aria-invalid={error !== null}
              />
            </label>
            {error && (
              <p role="alert" className="text-destructive text-xs break-all">
                {error}
              </p>
            )}
            <div className="flex justify-end">
              <Button type="submit" loading={opening}>
                {t("player.route.open.url")}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
