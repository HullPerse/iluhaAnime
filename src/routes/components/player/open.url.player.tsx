import type { ChangeEvent, SubmitEvent as ReactSubmitEvent } from "react";
import { Link } from "lucide-react";
import { useCallback, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { openNativeUrlPreview, openPlayer } from "@/lib/player/playback.utils";
import { parseMediaUrl } from "@/lib/player/stream.url.utils";
import { formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { addNotification } from "@/store/notification.store";

function OpenUrl() {
  const { t } = useI18n();
  const [visible, setVisible] = useState<boolean>(false);
  const [value, setValue] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<boolean>(false);
  const open = useCallback<(native?: boolean) => Promise<void>>(
    async (native = false) => {
      const url = parseMediaUrl(value);

      if (!url) {
        setError(t("player.route.url.invalid"));

        return;
      }

      setError(null);
      if (native) {
        setVisible(false);
        setValue("");
        const [, failure] = await attempt(openNativeUrlPreview(url));
        if (failure)
          addNotification(
            t("player.folder.open.failed.player"),
            "error",
            formatErrorDetail(failure),
          );
        return;
      }

      setOpening(true);
      const [, failure] = await attempt(openPlayer([url]));
      setOpening(false);

      if (failure) setError(formatErrorDetail(failure));
      else {
        setVisible(false);
        setValue("");
      }
    },
    [value, setError, t, setOpening, setVisible, setValue],
  );

  const handleClick = useCallback<() => void>(() => {
    setError(null);
    setVisible(true);
  }, [setError, setVisible]);
  const handleSetVisible = useCallback<() => void>(() => setVisible(false), [setVisible]);
  const handlecanClose = useCallback<() => boolean>(() => !opening, [opening]);
  const handleSubmit = useCallback<(event: ReactSubmitEvent<HTMLFormElement>) => void>(
    (event) => {
      event.preventDefault();

      if (!opening) ignore(open());
    },
    [opening, open],
  );
  const handleChange = useCallback<
    (event: ChangeEvent<HTMLInputElement, HTMLInputElement>) => void
  >(
    (event) => {
      setValue(event.target.value);
      setError(null);
    },
    [setValue, setError],
  );

  return (
    <>
      <Button onClick={handleClick}>
        <Link className="size-4" />
        {t("player.route.open.url")}
      </Button>
      {visible && (
        <Modal
          header={t("player.route.open.url")}
          width="xs"
          onClose={handleSetVisible}
          canClose={handlecanClose}
        >
          <form className="flex flex-col gap-2" onSubmit={handleSubmit}>
            <label className="flex flex-col gap-1">
              {t("player.route.url.label")}
              <Input
                value={value}
                onChange={handleChange}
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
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" disabled={opening} onClick={() => ignore(open(true))}>
                {t("player.folder.open.native.preview")}
              </Button>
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

export default OpenUrl;
