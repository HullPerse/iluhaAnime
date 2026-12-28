import { attemptSync } from "../attempt/attempt.ts";
import type {
  WorkerMethods,
  WorkerOutputValidators,
  WorkerPending,
  WorkerReply,
} from "../types/core/worker.d.ts";

export function createWorkerRequests<Methods extends WorkerMethods>(
  worker: Worker,
  validators: WorkerOutputValidators<Methods>,
) {
  const pending = new Map<number, WorkerPending>();
  let nextId = 0;

  return {
    send<Method extends keyof Methods>(
      method: Method,
      input: Methods[Method]["input"],
      transfer: Transferable[],
    ): Promise<Methods[Method]["output"]> {
      const id = ++nextId;

      return new Promise((resolve, reject) => {
        pending.set(id, {
          settle(reply) {
            if (!reply.ok) {
              reject(new Error(reply.error));

              return;
            }
            if (validators[method](reply.output)) resolve(reply.output);
            else reject(new Error(`Invalid worker response for ${String(method)}`));
          },
          reject,
        });

        const [, error] = attemptSync(() => worker.postMessage({ id, method, input }, transfer));
        if (!error) return;

        pending.delete(id);
        reject(error);
      });
    },
    settle(reply: WorkerReply) {
      const request = pending.get(reply.id);
      if (!request) return;

      pending.delete(reply.id);

      request.settle(reply);
    },
    rejectAll(error: Error) {
      for (const request of pending.values()) request.reject(error);

      pending.clear();
    },
  };
}
