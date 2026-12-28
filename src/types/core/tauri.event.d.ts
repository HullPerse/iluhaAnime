export type Unlisten = () => Promise<void>;

export type TauriEvent = {
  payload: unknown;
};

export interface TauriEventCall {
  event: string;
  handler: (event: TauriEvent) => void;
  unlisten: Unlisten;
  unlistenCount: number;
  resolve: () => void;
  reject: (error: unknown) => void;
}
