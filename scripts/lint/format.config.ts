import type { UserConfig } from "vite-plus";

export const formatConfig = {
  ignorePatterns: ["src-tauri/**", "md/**", "benches/.labs/**", "src/types/core/ipc.generated.ts"],
} satisfies NonNullable<UserConfig["fmt"]>;
