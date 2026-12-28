import type { UserConfig } from "vite-plus";

import { ViteRules } from "./rules.config.ts";

export const lintConfig = {
  ignorePatterns: [
    "src-tauri/**",
    "dist/**",
    ".agents/skills/hp-docs/templates/**",
    "benches/.labs/**",
  ],
  plugins: ["react", "typescript", "oxc"],
  jsPlugins: [
    { name: "project", specifier: "./scripts/lint/project.plugin.mjs" },
    { name: "landmines", specifier: "@interfere/landmines" },
    { name: "@stylistic", specifier: "@stylistic/eslint-plugin" },
    {
      name: "react-doctor",
      specifier: "oxlint-plugin-react-doctor",
    },
    {
      name: "query",
      specifier: "oxlint-plugin-query",
    },
    {
      name: "vite-plus",
      specifier: "vite-plus/oxlint-plugin",
    },
  ],
  rules: ViteRules,
  settings: {
    "react-doctor": {
      portedRuleMode: "curated",
    },
  },
  overrides: [
    {
      files: ["packages/**/*.{js,jsx,ts,tsx}", "src/config/**/*.{js,jsx,ts,tsx}"],
      rules: { "eslint/id-length": "off" },
    },
    {
      files: ["src/types/core/ipc.generated.ts"],
      rules: { "eslint/id-length": "off" },
    },
    {
      files: ["packages/hputils/src/attempt/attempt.ts"],
      rules: { "project/prefer-attempt": "off" },
    },
    {
      files: ["packages/hputils/src/signal/signal.ts"],
      rules: { "typescript/consistent-type-assertions": "off" },
    },
    {
      files: ["scripts/**"],
      rules: {
        "no-console": "off",
      },
    },
    {
      files: ["scripts/**", "benches/**", "packages/hputils/**"],
      rules: {
        "eslint/max-depth": "off",
      },
    },
    {
      files: [
        "src/routes/components/collection/lab*.tsx",
        "src/routes/cards.lab.route.tsx",
        "src/config/cards/lab.fixtures.config.ts",
      ],
      rules: {
        "eslint/no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@/api/cards.api", "@/api/cards.api/*", "@/hooks/cards", "@/hooks/cards/*"],
                message: "The cards lab must stay independent from the cards API.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["src/components/shared/lightbox/vk.embed.media.tsx"],
      rules: {
        "react/iframe-missing-sandbox": "off",
      },
    },
    {
      files: ["src/**/*.{js,jsx,ts,tsx}"],
      rules: {
        "project/no-comments": "warn",
        "project/explicit-react-hook-types": "warn",
        "project/types-directory": "warn",
      },
    },
  ],
  options: {
    typeAware: true,
    typeCheck: true,
  },
} satisfies NonNullable<UserConfig["lint"]>;
