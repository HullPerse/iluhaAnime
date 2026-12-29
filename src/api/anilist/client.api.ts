import { attempt } from "@hullperse/hp_utils/attempt";

import { tauriTransport } from "@/api/transport.api";
import { anilistProxyArgs } from "@/lib/anilist/anilist.proxy.utils";
import { noteNetworkFailure, noteNetworkSuccess } from "@/lib/core/system/network.health.utils";
import type { AnilistApiConfig } from "@/types/api/anilist";
import type { RegisteredCommandName } from "@/types/core/ipc.generated";
import type { ApiTransport } from "@/types/core/transport";

export class AnilistClient {
  private readonly transport: ApiTransport;

  private readonly proxyUrl: string | null | (() => string | null);

  constructor(config: AnilistApiConfig = {}) {
    this.transport = config.transport ?? tauriTransport;
    this.proxyUrl = config.proxyUrl ?? null;
  }

  private proxy(): Record<string, string> {
    const resolved = typeof this.proxyUrl === "function" ? this.proxyUrl() : this.proxyUrl;

    return anilistProxyArgs(resolved);
  }

  protected async call<T>(
    command: RegisteredCommandName,
    args: Record<string, unknown> = {},
  ): Promise<T> {
    const [value, error] = await attempt(
      this.transport.call<T>(command, { ...this.proxy(), ...args }),
    );

    if (error !== null) {
      noteNetworkFailure(error);
      throw error;
    }

    noteNetworkSuccess();

    return value;
  }
}
