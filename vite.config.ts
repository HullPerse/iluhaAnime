import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins } from "vite-plus";
import { localConfigPlugin } from "./scripts/vite/override.plugin.ts";
import { formatConfig } from "./scripts/lint/format.config.ts";
import { lintConfig } from "./scripts/lint/lint.config.ts";
import {
  COVERAGE_EXCLUDE,
  COVERAGE_INCLUDE,
  DEDUPE_MODULES,
  DEV_SERVER,
  OPTIMIZE_DEPS,
  SPLIT_GROUPS,
  TEST_PROJECTS,
} from "./src/config/vite.shared.config.ts";

export default defineConfig({
  fmt: formatConfig,
  lint: lintConfig,
  build: {
    rolldownOptions: {
      onLog(level, log, defaultHandler) {
        const id = log.id ?? "";
        const isCompilerRuntime =
          id.includes("react-compiler-runtime") || log.message.includes("react-compiler-runtime");

        if (log.code === "MODULE_LEVEL_DIRECTIVE" && isCompilerRuntime) return;
        defaultHandler(level, log);
      },
      output: {
        codeSplitting: {
          groups: [...SPLIT_GROUPS],
        },
      },
    },
    sourcemap: false,
  },

  clearScreen: false,

  optimizeDeps: {
    entries: ["index.html"],
    include: OPTIMIZE_DEPS,
  },

  plugins: lazyPlugins(async () => [
    react(),
    tailwindcss(),
    localConfigPlugin(resolve(import.meta.dirname, "config.local.json")),
  ]),

  resolve: {
    dedupe: DEDUPE_MODULES,
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },

  server: DEV_SERVER,

  test: {
    environment: "jsdom",
    setupFiles: ["src/tests/setup.ts"],
    testTimeout: 15000,
    coverage: {
      provider: "v8",
      reporter: ["text"],
      include: COVERAGE_INCLUDE,
      exclude: COVERAGE_EXCLUDE,
    },
    projects: TEST_PROJECTS,
  },
});
