export interface AniListPollResult {
  ok: boolean;
  added: number;
}

export interface AniListPollOptions {
  system?: boolean;
  silent?: boolean;
}

export interface SiteToggles {
  replies: boolean;
  merge: boolean;
  sequel: boolean;
}
