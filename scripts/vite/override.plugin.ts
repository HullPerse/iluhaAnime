import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { attempt } from "@hullperse/hp_utils/attempt";
import { isObject, readProperty } from "@hullperse/hp_utils/is";
import type { Plugin } from "vite-plus";

async function readJson(path: string): Promise<unknown> {
  const [value] = await attempt(readFile(path, "utf8").then((source) => JSON.parse(source)));

  return value;
}

export function localConfigPlugin(overridePath: string): Plugin {
  return {
    name: "config-dev-override",
    apply: "serve",
    async load(id) {
      if (!id.endsWith(".data.json")) return null;
      const overrides = await readJson(overridePath);
      const override = readProperty(overrides, basename(id), isObject);

      if (!override) return null;
      const original = await readJson(id);

      if (!isObject(original)) return null;

      return JSON.stringify({ ...original, ...override });
    },
  };
}
