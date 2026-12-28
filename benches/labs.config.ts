import { defineConfig } from "@pmndrs/labs";

export default defineConfig({
  runtime: "bun",
  nodeFlags: ["--allow-natives-syntax", "--expose-gc", "--logfile="],
  benchDir: "labs",
  benchMatch: "**/*.labs.bench.ts",
  blocks: 8,
  resultsDir: ".labs",
  alpha: 0.05,
  minDelta: 0.05,
  snapshotTolerance: 1e-9,
});
