import { attemptSync } from "@hullperse/hp_utils/attempt";
import { isBoolean, isObject, readProperty } from "@hullperse/hp_utils/is";

export const readFastLaunch = (): boolean => {
  if (typeof localStorage === "undefined") return false;
  const [raw, readError] = attemptSync(() => localStorage.getItem("iluha.v1.settings"));

  if (readError !== null || !raw) return false;
  const [parsed, parseError] = attemptSync((): unknown => JSON.parse(raw));

  if (parseError !== null || !isObject(parsed)) return false;
  const data = readProperty(parsed, "data", isObject);

  if (!data) return false;

  return readProperty(data, "fastLaunch", isBoolean) === true;
};
