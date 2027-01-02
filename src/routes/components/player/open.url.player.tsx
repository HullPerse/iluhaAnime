import type { ChangeEvent, SubmitEvent as ReactSubmitEvent } from "react";
import { Link } from "lucide-react";
import { useCallback, useState } from "react";

import Modal from "@/components/shared/modal.component";
import { Button } from "@/components/ui/button.component";
import { Input } from "@/components/ui/input.component";
import { useI18n } from "@/hooks/i18n.hook";
import { attempt } from "@hullperse/hp_utils/attempt";
import { openMediaUrl } from "@/lib/player/playback.utils";
import { parseMediaUrl } from "@/lib/player/stream.url.utils";
import { formatErrorDetail } from "@/lib/core/ui/notification.utils";
import { ignore } from "@/lib/core/shared/promise.utils";
import { addNotification } from "@/store/notification.store";

function OpenUrl() {
  const { t } = useI18n();
  const [visible, setVisible] = useState<boolean>(false);
  const [value, setValue] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const open = useCallback<() => Promise<void>>(async () => {
    const url = parseMediaUrl(value);

    if (!url) {
      setError(t("player.route.url.invalid"));

      return;
    }

    setError(null);
    setVisible(false);
    setValue("");
    const [, failure] = await attempt(openMediaUrl(url));
    if (failure) {
      addNotification(t("player.folder.open.failed.player"), "error", formatErrorDetail(failure));
    }
  }, [value, t]);

  const handleClick = useCallback<() => void>(() => {
    setError(null);
    setVisible(true);
  }, [setError, setVisible]);
  const handleSetVisible = useCallback<() => void>(() => setVisible(false), [setVisible]);
  const handleSubmit = useCallback<(event: ReactSubmitEvent<HTMLFormElement>) => void>(
    (event) => {
      event.preventDefault();

      ignore(open());
    },
    [open],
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
        <Modal header={t("player.route.open.url")} width="xs" onClose={handleSetVisible}>
          <form className="flex flex-col gap-2" onSubmit={handleSubmit}>
            <label className="flex flex-col gap-1">
              {t("player.route.url.label")}
              <Input
                value={value}
                onChange={handleChange}
                placeholder="https://"
                aria-invalid={error !== null}
              />
            </label>
            {error && (
              <p role="alert" className="text-destructive text-xs break-all">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="submit">{t("player.route.open.url")}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export default OpenUrl;
