import { assertSchema } from "@/lib/core/system/invoke.utils";
import {
  DailyBootstrapSchema,
  DailyChronologyCoversSchema,
  DailyChronologySchema,
  DailyFramesViewSchema,
  DailyGuessViewSchema,
  DailyHistorySchema,
  DailyOpGuessViewSchema,
  DailyOpViewSchema,
  DailySearchIndexSchema,
} from "@/schemas/daily.schema";
import { tauriTransport } from "@/api/transport.api";
import type {
  DailyBootstrap,
  DailyChronologyView,
  DailyFramesView,
  DailyGuessView,
  DailyHistoryItem,
  DailyHistoryMode,
  DailyMode,
  DailyOpGuessView,
  DailyOpView,
  DailySearchEntry,
} from "@/types/api/daily";
import type { ApiTransport } from "@/types/core/transport";
import { createDailyClient } from "@/types/core/ipc.generated";
import type { DailyClient } from "@/types/core/ipc.generated";

export class DailyApi {
  private readonly dailyClient: DailyClient;

  constructor(transport: ApiTransport = tauriTransport) {
    this.dailyClient = createDailyClient((command, args) => transport.call(command, args));
  }

  async bootstrap(day: string): Promise<DailyBootstrap> {
    return assertSchema(await this.dailyClient.bootstrap({ day }), DailyBootstrapSchema);
  }

  async chronology(
    day: string,
    slots: DailyChronologyView["slots"] | null = null,
    submit = false
  ): Promise<DailyChronologyView> {
    return assertSchema(
      await this.dailyClient.chronology({ day, slots, submit }),
      DailyChronologySchema
    );
  }

  async chronologyCovers(ids: number[], proxyUrl: string | null): Promise<Record<string, string>> {
    return assertSchema(
      await this.dailyClient.chronologyCovers({ ids, proxyUrl }),
      DailyChronologyCoversSchema
    );
  }

  async searchIndex(): Promise<DailySearchEntry[]> {
    return assertSchema(await this.dailyClient.searchIndex(), DailySearchIndexSchema);
  }

  async prepare(
    day: string,
    mode: DailyMode,
    proxyUrl: string | null = null
  ): Promise<DailyFramesView> {
    return assertSchema(
      await this.dailyClient.prepare({ day, mode, proxyUrl }),
      DailyFramesViewSchema
    );
  }

  async revealFrames(day: string, proxyUrl: string | null = null): Promise<DailyFramesView> {
    return assertSchema(
      await this.dailyClient.revealFrames({ day, proxyUrl }),
      DailyFramesViewSchema
    );
  }

  async prepareOp(day: string, proxyUrl: string | null = null): Promise<DailyOpView> {
    return assertSchema(await this.dailyClient.prepareOp({ day, proxyUrl }), DailyOpViewSchema);
  }

  async prepareAudio(day: string, proxyUrl: string | null = null): Promise<DailyOpView> {
    return assertSchema(await this.dailyClient.prepareAudio({ day, proxyUrl }), DailyOpViewSchema);
  }

  async guessAudio(
    day: string,
    mediaId: number,
    proxyUrl: string | null = null
  ): Promise<DailyOpGuessView> {
    return assertSchema(
      await this.dailyClient.guessAudio({ day, mediaId, proxyUrl }),
      DailyOpGuessViewSchema
    );
  }

  async skipAudio(day: string): Promise<DailyOpGuessView> {
    return assertSchema(await this.dailyClient.skipAudio({ day }), DailyOpGuessViewSchema);
  }

  async guessOp(
    day: string,
    mediaId: number,
    proxyUrl: string | null = null
  ): Promise<DailyOpGuessView> {
    return assertSchema(
      await this.dailyClient.guessOp({ day, mediaId, proxyUrl }),
      DailyOpGuessViewSchema
    );
  }

  async skipOp(day: string): Promise<DailyOpGuessView> {
    return assertSchema(await this.dailyClient.skipOp({ day }), DailyOpGuessViewSchema);
  }

  async guess(
    day: string,
    mode: DailyMode,
    mediaId: number,
    proxyUrl: string | null = null
  ): Promise<DailyGuessView> {
    return assertSchema(
      await this.dailyClient.guess({ day, mode, mediaId, proxyUrl }),
      DailyGuessViewSchema
    );
  }

  async skip(
    day: string,
    mode: DailyMode,
    proxyUrl: string | null = null
  ): Promise<DailyGuessView> {
    return assertSchema(await this.dailyClient.skip({ day, mode, proxyUrl }), DailyGuessViewSchema);
  }

  async history(day: string, mode: DailyHistoryMode, limit = 20): Promise<DailyHistoryItem[]> {
    return assertSchema(await this.dailyClient.history({ day, mode, limit }), DailyHistorySchema);
  }

  async reset(): Promise<void> {
    await this.dailyClient.reset();
  }
}

export const dailyApi = new DailyApi();
