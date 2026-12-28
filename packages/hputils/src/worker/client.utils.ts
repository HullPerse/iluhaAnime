import type { WorkerMethods, WorkerOutputValidators, WorkerReply } from "../types/core/worker.d.ts";
import { isNumber, isObject, isString, readProperty } from "../is/is.ts";
import { createWorkerRequests } from "./requests.utils.ts";

const isWorkerReply = (data: unknown): data is WorkerReply => {
  if (!isObject(data) || readProperty(data, "id", isNumber) === undefined) return false;
  if (!("ok" in data)) return false;

  if (data.ok === true) return "output" in data;

  return data.ok === false && readProperty(data, "error", isString) !== undefined;
};

/**
 * Owns the worker transport and correlates requests with replies.
 * @param worker Worker whose message and error handlers the client owns.
 * @param validators Output guards keyed by method, applied before resolving responses.
 * @param onError Receives fatal transport errors after the worker is disposed.
 * @returns Methods for sending typed requests and terminating the worker.
 */
export function createWorkerClient<Methods extends WorkerMethods>(
  worker: Worker,
  validators: WorkerOutputValidators<Methods>,
  onError: (error: Error) => void,
) {
  const requests = createWorkerRequests<Methods>(worker, validators);
  let closed: Error | undefined;

  const dispose = (error: Error = new DOMException("Worker disposed", "AbortError")) => {
    if (closed) return;

    closed = error;

    worker.terminate();
    worker.onmessage = null;
    worker.onerror = null;
    worker.onmessageerror = null;

    requests.rejectAll(error);
  };

  const fail = (error: Error) => {
    if (closed) return;

    dispose(error);
    onError(error);
  };

  worker.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (isWorkerReply(data)) requests.settle(data);
    else fail(new Error("Invalid worker response"));
  };

  worker.onerror = (event) => fail(new Error(event.message || "Worker execution failed"));
  worker.onmessageerror = () => fail(new Error("Worker response could not be decoded"));

  return {
    request<Method extends keyof Methods>(
      method: Method,
      input: Methods[Method]["input"],
      transfer: Transferable[] = [],
    ): Promise<Methods[Method]["output"]> {
      if (closed) return Promise.reject(closed);

      return requests.send(method, input, transfer);
    },
    dispose,
  };
}
