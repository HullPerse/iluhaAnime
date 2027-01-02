import { BinaryHeap } from "@/lib/core/queue/binary.heap.utils";
import type { QueuedPageTask } from "@/types/manga/page.queue";

const pageQueues = new Map<string, { heap: BinaryHeap<QueuedPageTask>; running: boolean }>();
let nextTaskSeq = 0;

function comparePageTasks(left: QueuedPageTask, right: QueuedPageTask): number {
  const byPage = left.page - right.page;

  return byPage === 0 ? left.seq - right.seq : byPage;
}

async function drainPageQueue(
  key: string,
  queue: { heap: BinaryHeap<QueuedPageTask>; running: boolean },
) {
  while (queue.heap.size > 0) {
    const task = queue.heap.pop();

    if (!task) break;
    await task.run();
  }

  queue.running = false;

  if (queue.heap.size === 0 && pageQueues.get(key) === queue) pageQueues.delete(key);
}

export function enqueueMangaPage<T>(key: string, page: number, run: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let queue = pageQueues.get(key);

    if (!queue) {
      queue = { heap: new BinaryHeap(comparePageTasks), running: false };
      pageQueues.set(key, queue);
    }

    const active = queue;
    active.heap.push({
      page,
      seq: nextTaskSeq,
      run: () => Promise.resolve().then(run).then(resolve).catch(reject),
    });
    nextTaskSeq += 1;

    if (!active.running) {
      active.running = true;
      queueMicrotask(() => {
        drainPageQueue(key, active).catch(() => undefined);
      });
    }
  });
}
