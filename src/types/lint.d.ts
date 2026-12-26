import type { UserConfig } from "vite-plus";

export type RuleConfig = NonNullable<NonNullable<UserConfig["lint"]>["rules"]>[string];
