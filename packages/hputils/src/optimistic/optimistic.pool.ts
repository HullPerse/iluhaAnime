import { OptimisticController } from "./optimistic.controller.ts";
import type {
  OptimisticControllerOptions,
  OptimisticMutationCache,
  OptimisticPoolEntry,
} from "../types/core/optimistic.d.ts";

/** Shares controllers among consumers of the same cache entry and client instance. */
export class OptimisticControllerPool<Data extends object, Change extends object> {
  private readonly clients = new WeakMap<object, Map<string, OptimisticPoolEntry<Data, Change>>>();

  /** Returns an existing controller without adding a consumer, or null if none exists. */
  get = (client: object, key: string): OptimisticController<Data, Change> | null =>
    this.clients.get(client)?.get(key)?.controller ?? null;

  /**
   * Acquires a shared controller for a cache entry.
   * @param client Owning cache client, matched by object identity.
   * @param key Stable cache entry identifier within that client.
   * @param options Latest behavior for the shared controller.
   * @param cache Adapter used when creating the controller for this entry.
   * @returns The controller and a release callback to call once per acquisition. The final release flushes pending work.
   */
  acquire = (
    client: object,
    key: string,
    options: OptimisticControllerOptions<Data, Change>,
    cache: OptimisticMutationCache<Data>,
  ) => {
    let entries = this.clients.get(client);
    if (!entries) {
      entries = new Map();
      this.clients.set(client, entries);
    }

    const entry = entries.get(key) ?? this.createEntry(entries, key, options, cache);
    entry.consumers += 1;
    entry.controller.setOptions(options);

    return {
      controller: entry.controller,
      release: () => {
        entry.consumers -= 1;
        if (entry.consumers > 0) return;
        entry.controller.flush();
        entry.removeIfIdle();
      },
    };
  };

  private createEntry(
    entries: Map<string, OptimisticPoolEntry<Data, Change>>,
    key: string,
    options: OptimisticControllerOptions<Data, Change>,
    cache: OptimisticMutationCache<Data>,
  ) {
    const controller = new OptimisticController(options, cache);
    const removeIfIdle = (): void => {
      if (entry.consumers > 0 || controller.status.get().pendingKeys.size > 0) return;
      if (entries.get(key) !== entry) return;
      entries.delete(key);
      unsubscribe();
    };
    const entry = { controller, consumers: 0, removeIfIdle };
    entries.set(key, entry);
    const unsubscribe = controller.status.subscribe(removeIfIdle);

    return entry;
  }
}
