import { attempt } from "../attempt/attempt.ts";
import { Debouncer } from "../debounce/debounce.ts";
import { createSimpleCell } from "../shared/shared.ts";
import type { Cell } from "../types/core/signal.d.ts";
import type {
  OptimisticControllerOptions,
  OptimisticMutationCache,
  OptimisticMutationController,
  OptimisticMutationStatus,
} from "../types/core/optimistic.d.ts";

/** Projects pending edits onto a confirmed snapshot and serializes writes to the persistence adapter. */
export class OptimisticController<
  Data extends object,
  Change extends object,
> implements OptimisticMutationController<Change> {
  readonly status: Cell<OptimisticMutationStatus>;

  private options: OptimisticControllerOptions<Data, Change>;
  private readonly cache: OptimisticMutationCache<Data>;
  private readonly queue = new Map<string, Change>();
  private readonly uncertain = new Set<string>();
  private readonly debouncer: Debouncer<[]>;
  private confirmed?: Data;
  private active?: Change;
  private ready = false;
  private refresh = false;

  /**
   * Creates a controller for a single cache entry.
   * @param options Keying, session guard, projection and persistence for desired-state changes.
   * @param cache Adapter for reading, cancelling, updating and invalidating that entry.
   */
  constructor(
    options: OptimisticControllerOptions<Data, Change>,
    cache: OptimisticMutationCache<Data>,
  ) {
    this.options = options;
    this.cache = cache;
    this.status = createSimpleCell<OptimisticMutationStatus>({
      pendingKeys: new Set<string>(),
      error: null,
    });
    this.debouncer = new Debouncer<[]>(
      () => {
        this.ready = true;
        void this.drain();
      },
      { wait: options.wait, maxWait: options.maxWait },
    );
  }

  /** Updates behavior for future changes. In-flight saves retain their original options. */
  setOptions = (options: OptimisticControllerOptions<Data, Change>): void => {
    const waitChanged = options.wait !== this.options.wait;
    const maxWaitChanged = options.maxWait !== this.options.maxWait;

    if (waitChanged || maxWaitChanged) {
      this.debouncer.setOptions({ wait: options.wait, maxWait: options.maxWait });
    }
    this.options = options;
  };

  /**
   * Applies an optimistic edit and schedules persistence. A newer queued edit with the same key replaces the older one.
   * @param next Desired state to project onto the cache. Ignored when the session is stale or no snapshot is available.
   */
  change = (next: Change): void => {
    const options = this.options;
    if (!options.isCurrent()) return;

    if (!this.confirmed) {
      this.cache.cancel();
      this.confirmed = this.cache.read();
    }
    if (!this.confirmed) return;

    this.queue.set(options.key(next), next);
    this.ready = false;
    this.updateStatus({ error: null });
    this.publish();
    this.debouncer.maybeExecute();
  };

  /** Makes pending changes eligible for saving immediately. In-flight requests continue to serialize writes. */
  flush = (): void => {
    this.debouncer.flush();
  };

  /** Clears the published error without changing the queue. */
  resetError = (): void => {
    this.updateStatus({ error: null });
  };

  private readonly persist = async (
    change: Change,
    options: OptimisticControllerOptions<Data, Change>,
  ): Promise<Data> => options.save(change);

  private async drain(): Promise<void> {
    if (!this.canDrain()) return;

    while (this.canTakeNext()) {
      const next = this.dequeue();
      if (!next) break;

      await this.execute(next);
    }

    this.finalize();
  }

  private canDrain(): boolean {
    return !this.active && this.ready && this.confirmed !== undefined;
  }

  private canTakeNext(): boolean {
    return this.ready && this.queue.size > 0 && this.options.isCurrent();
  }

  private dequeue(): Change | undefined {
    const confirmed = this.confirmed;
    if (!confirmed) return undefined;
    const { shouldSend } = this.options;

    for (const [key, change] of this.queue) {
      this.queue.delete(key);
      if (this.uncertain.has(key) || shouldSend(confirmed, change)) return change;
    }

    return undefined;
  }

  private async execute(change: Change): Promise<void> {
    const options = this.options;
    const key = options.key(change);
    this.active = change;
    this.publish();

    const [updated, error] = await attempt(this.persist(change, options));
    this.active = undefined;
    if (error) {
      this.refresh = true;
      this.uncertain.add(key);
      if (!this.queue.has(key)) this.updateStatus({ error });
    } else {
      this.uncertain.delete(key);
      this.confirmed = updated;
    }
    this.publish();
  }

  private publish(): void {
    const options = this.options;
    const confirmed = this.confirmed;
    if (!options.isCurrent() || !confirmed) return;

    this.cache.cancel();
    this.cache.write(this.project(confirmed, options));

    const pendingKeys = new Set(this.queue.keys());
    if (this.active) pendingKeys.add(options.key(this.active));
    this.updateStatus({ pendingKeys });
  }

  private project(confirmed: Data, options: OptimisticControllerOptions<Data, Change>): Data {
    let projected = confirmed;
    if (this.active) projected = options.apply(projected, this.active);
    for (const change of this.queue.values()) projected = options.apply(projected, change);

    return projected;
  }

  private finalize(): void {
    const options = this.options;
    if (!options.isCurrent()) this.queue.clear();
    if (this.queue.size > 0) return;

    this.publish();
    this.confirmed = undefined;
    this.ready = false;
    this.updateStatus({ pendingKeys: new Set<string>() });
    if (this.refresh && options.isCurrent()) this.cache.invalidate();
    this.refresh = false;
    this.uncertain.clear();
  }

  private updateStatus(patch: Partial<OptimisticMutationStatus>): void {
    this.status.update((current) => ({ ...current, ...patch }));
  }
}
