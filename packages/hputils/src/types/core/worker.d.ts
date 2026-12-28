export type WorkerMethods = Record<string, { input: unknown; output: unknown }>;

export type WorkerRequest<Methods extends WorkerMethods> = {
  [Method in keyof Methods]: { id: number; method: Method; input: Methods[Method]["input"] };
}[keyof Methods];

export type WorkerReply<Output = unknown> =
  | { id: number; ok: true; output: Output }
  | { id: number; ok: false; error: string };

export type WorkerResult<Output> = { output: Output; transfer?: Transferable[] };

export type WorkerHandlers<Methods extends WorkerMethods> = {
  [Method in keyof Methods]: (
    input: Methods[Method]["input"],
  ) => WorkerResult<Methods[Method]["output"]> | Promise<WorkerResult<Methods[Method]["output"]>>;
};

export type WorkerOutputValidators<Methods extends WorkerMethods> = {
  [Method in keyof Methods]: (output: unknown) => output is Methods[Method]["output"];
};

export type WorkerPending = {
  settle: (reply: WorkerReply) => void;
  reject: (error: Error) => void;
};

export type WorkerFactory<Controller> = (
  signal: AbortSignal,
  onError: (error: Error) => void,
) => Promise<Controller>;

export type WorkerState<Controller> =
  | { status: "loading"; controller?: undefined }
  | { status: "error"; controller?: undefined; error: Error }
  | { status: "ready"; controller: Controller };
