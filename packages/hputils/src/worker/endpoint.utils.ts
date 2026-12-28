import { attempt, attemptSync } from "../attempt/attempt.ts";
import type {
  WorkerHandlers,
  WorkerMethods,
  WorkerReply,
  WorkerRequest,
} from "../types/core/worker.d.ts";

/**
 * Processes requests in arrival order, awaiting each handler before the next request.
 * @param handlers Implementations keyed by method. Return output and an optional transfer list.
 * @example
 * serveWorker<{ sum: { input: number[]; output: number } }>({
 *   sum: (values) => ({ output: values.reduce((total, value) => total + value, 0) }),
 * });
 */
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
          },
        ),
      );

      if (postError) {
        globalThis.postMessage({ id, ok: false, error: postError.message } satisfies WorkerReply);
      }
    });
  });
}
