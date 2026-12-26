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

  constructor(
    options: OptimisticControllerOptions<Data, Change>,
    cache: OptimisticMutationCache<Data>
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
      { wait: options.wait }
    );
  }

  setOptions = (options: OptimisticControllerOptions<Data, Change>): void => {
    if (options.wait !== this.options.wait) this.debouncer.setOptions({ wait: options.wait });
    this.options = options;
  };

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

  flush = (): void => {
    this.debouncer.flush();
  };

  resetError = (): void => {
    this.updateStatus({ error: null });
  };

  private readonly persist = async (
    change: Change,
    options: OptimisticControllerOptions<Data, Change>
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
