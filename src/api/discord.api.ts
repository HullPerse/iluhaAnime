import type { DiscordApiConfig } from "@/types/api/discord";
import type { RegisteredCommandName } from "@/types/core/ipc.generated";
import { tauriTransport } from "@/api/transport.api";
import type { ApiTransport } from "@/types/core/transport";
import type { DiscordActivity, DiscordPresenceSource } from "@/types/core/discord";

class DiscordApi {
  private readonly transport: ApiTransport;

  constructor(config: DiscordApiConfig = {}) {
    this.transport = config.transport ?? tauriTransport;
  }

  private call<T>(
    command: RegisteredCommandName,
    args?: Record<string, unknown>,
  ): Promise<Awaited<T>> {
    return this.transport.call<T>(command, args);
  }

  configure(enabled: boolean): Promise<void> {
    return this.call("discord_presence_configure", { enabled });
  }

  set(source: DiscordPresenceSource, activity: DiscordActivity): Promise<void> {
    return this.call("discord_presence_set", { source, activity });
  }

  clear(source: DiscordPresenceSource): Promise<void> {
    return this.call("discord_presence_clear", { source });
  }
}

export const discordApi = new DiscordApi();
