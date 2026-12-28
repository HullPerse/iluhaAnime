import { Debouncer } from "@hullperse/hp_utils/debounce";

const PIN_DESCRIPTION_MS = 3000;

export function createPinTimer(
  onExpire: () => void,
  waitMs: number = PIN_DESCRIPTION_MS,
): Debouncer<[]> {
  return new Debouncer<[]>(onExpire, { wait: waitMs });
}
