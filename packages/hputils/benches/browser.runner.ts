import { runBenchmarks } from "./cache.deque.bench.ts";

interface HeapPerformance extends Performance {
  memory?: { usedJSHeapSize: number };
}

interface BenchWindow extends Window {
  gc?: () => void;
  runCacheDequeBenchmarks?: (runtime: string) => ReturnType<typeof runBenchmarks>;
}

function attachBenchmarks(browser: BenchWindow): void {
  const clock: HeapPerformance = performance;
  const gc = browser.gc;
  const memory = clock.memory;

  browser.runCacheDequeBenchmarks = (runtime) =>
    runBenchmarks(
      runtime,
      gc && memory ? { collect: gc, read: () => clock.memory?.usedJSHeapSize ?? 0 } : undefined,
    );
}

if (typeof window !== "undefined") attachBenchmarks(window);
