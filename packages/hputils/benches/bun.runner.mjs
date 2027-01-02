import { heapStats } from "bun:jsc";
import { runBenchmarks } from "./cache.deque.bench.ts";

const result = runBenchmarks(`Bun ${Bun.version} (JavaScriptCore)`, {
  collect: () => Bun.gc(true),
  read: () => {
    const { heapSize, extraMemorySize } = heapStats();

    return heapSize + extraMemorySize;
  },
});
console.log(JSON.stringify(result, null, 2));
