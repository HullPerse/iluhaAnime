import type { UserConfig } from "vite-plus";

export const formatConfig = {
  printWidth: 100,
  trailingComma: "es5",
  sortImports: false,
  sortPackageJson: false,
  ignorePatterns: ["src-tauri/**", "md/**", "benches/.labs/**", "src/types/core/ipc.generated.ts"],
} satisfies NonNullable<UserConfig["fmt"]>;
