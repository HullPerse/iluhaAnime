import { attempt, attemptSync } from "../attempt/attempt.ts";
import type {
  WorkerHandlers,
  WorkerMethods,
  WorkerReply,
  WorkerRequest,
} from "../types/core/worker.d.ts";

/** Processes worker requests sequentially, including asynchronous handlers. */
export function serveWorker<Methods extends WorkerMethods>(handlers: WorkerHandlers<Methods>) {
  let sequence = Promise.resolve();

  globalThis.addEventListener("message", ({ data }: MessageEvent<WorkerRequest<Methods>>) => {
    sequence = sequence.then(async () => {
      const { id, method, input } = data;
      const [result, error] = await attempt(Promise.resolve().then(() => handlers[method](input)));

      if (error) {
        const message = {
          id,
          ok: false,
          error: error.message,
        };

        return globalThis.postMessage(message);
      }

      const [, postError] = attemptSync(() =>
        globalThis.postMessage(
          { id, ok: true, output: result.output } satisfies WorkerReply<
            Methods[keyof Methods]["output"]
          >,
          {
            transfer: result.transfer ?? [],
          }
        )
      );

      if (postError) {
        globalThis.postMessage({ id, ok: false, error: postError.message } satisfies WorkerReply);
      }
    });
  });
}
