import type { RegisteredCommandName } from "@/types/core/ipc.generated";
import type { LearningStatRow, UnifiedIndexRow } from "@/types/search/search";

import type { ApiTransport } from "@/types/core/transport";
import type { UnifiedIndexApiConfig, IndexEntryInput } from "@/types/api/unified.index";
import { tauriTransport } from "@/api/transport.api";

class UnifiedIndexApi {
  private readonly transport: ApiTransport;

  constructor(config: UnifiedIndexApiConfig = {}) {
    this.transport = config.transport ?? tauriTransport;
  }

  private call<T>(command: RegisteredCommandName, args?: Record<string, unknown>): Promise<T> {
    return this.transport.call<T>(command, args);
  }

  searchUnifiedIndex(
    query: string,
    scope?: string | null,
    limit?: number,
  ): Promise<UnifiedIndexRow[]> {
    return this.call("search_unified_index", { query, scope, limit });
  }

  listLearningStats(ttlDays?: number): Promise<LearningStatRow[]> {
    return this.call("list_learning_stats", { ttlDays });
  }

  upsertUnifiedIndex(entries: IndexEntryInput[]): Promise<void> {
    return this.call("upsert_unified_index", { entries });
  }

  optimizeUnifiedIndex(): Promise<void> {
    return this.call("optimize_unified_index");
  }

  clearIndexScope(scope: string): Promise<void> {
    return this.call("clear_unified_index_scope", { scope });
  }

  pruneIndexScope(scope: string, keepIds: string[]): Promise<void> {
    return this.call("prune_unified_index_scope", { scope, keepIds });
  }

  deleteIndexEntry(id: string): Promise<number> {
    return this.call("delete_unified_index_entry", { id });
  }

  recordIndexAction(action: string, id: string): Promise<void> {
    return this.call("record_unified_index_action", { action, id });
  }

  recordIndexValAction(action: string, value: string, scope?: string | null): Promise<number> {
    return this.call("record_unified_index_value_action", { action, value, scope });
  }
}

export const unifiedIndexApi = new UnifiedIndexApi();
