export const queryKeys = {
  playerRadioPlaylist: (
    path: string,
    count: number,
  ): readonly ["player-radio-playlist", string, number] => ["player-radio-playlist", path, count],
  newsFeed: (page: number, proxy: string): readonly ["news_feed", number, string] => [
    "news_feed",
    page,
    proxy,
  ],
  customEmoji: (): readonly ["custom-emoji"] => ["custom-emoji"],
  torrents: (): readonly ["torrents"] => ["torrents"],
  torrentFiles: (id: number, lite = false): readonly ["torrent-files", number, "full" | "lite"] => [
    "torrent-files",
    id,
    lite ? "lite" : "full",
  ],
  torrentDiagnostics: (id: number, infoHash?: string) =>
    infoHash === undefined ? ["torrent_diagnostics", id] : ["torrent_diagnostics", id, infoHash],
  torrentListenPort: (): readonly ["torrent-listen-port"] => ["torrent-listen-port"],
  partialLeftovers: (): readonly ["partial-leftovers"] => ["partial-leftovers"],
  streamSearch: (
    source: string,
    query: string,
    page: number,
    filtersKey: string,
  ): readonly ["stream_search", string, string, number, string] => [
    "stream_search",
    source,
    query,
    page,
    filtersKey,
  ],
  streamConstants: (source = "animelib"): readonly ["stream_constants", string] => [
    "stream_constants",
    source,
  ],
  streamTitle: (source: string, slug: string): readonly ["stream_title", string, string] => [
    "stream_title",
    source,
    slug,
  ],
  streamHistoryRecent: (source = "animelib"): readonly ["stream_history_recent", string] => [
    "stream_history_recent",
    source,
  ],
  streamHistoryForAnime: (animeId: string): readonly ["stream_history_anime", string] => [
    "stream_history_anime",
    animeId,
  ],
  streamHistoryProgress: (animeId: string): readonly ["stream_history_progress", string] => [
    "stream_history_progress",
    animeId,
  ],
  streamHistoryProgressMany: (
    idsKey: string,
  ): readonly ["stream_history_progress_many", string] => ["stream_history_progress_many", idsKey],
  streamPlayers: (
    source: string,
    episodeId: string,
  ): readonly ["stream_players", string, string] => ["stream_players", source, episodeId],
  streamSources: (
    source: string,
    episodeId: string,
    variantId: string,
  ): readonly ["stream_sources", string, string, string] => [
    "stream_sources",
    source,
    episodeId,
    variantId,
  ],
  anilistEpisodePreviews: (anilistId: number): readonly ["anilist_episode_previews", number] => [
    "anilist_episode_previews",
    anilistId,
  ],
  anilistSession: (): readonly ["anilist_session"] => ["anilist_session"],
  animeFull: (
    id: number,
    proxy: string,
    loggedIn: boolean,
  ): readonly ["anime_full", number, string, 0 | 1] => ["anime_full", id, proxy, loggedIn ? 1 : 0],
  animeInlineSearch: (
    query: string,
    adult: boolean,
  ): readonly ["anime_inline_search", string, 0 | 1] => [
    "anime_inline_search",
    query,
    adult ? 1 : 0,
  ],
  animeFranchise: (id: number): readonly ["franchise", number] => ["franchise", id],
  animeFranchiseRefresh: (
    id: number,
    refreshKey: number,
  ): readonly ["franchise", number, number] => [...queryKeys.animeFranchise(id), refreshKey],
  animeRecommendations: (id: number): readonly ["anime_recommendations", number] => [
    "anime_recommendations",
    id,
  ],
  profileRecommendations: (
    userId: number | null,
  ): readonly ["anilist_profile_recommendations", number | null] => [
    "anilist_profile_recommendations",
    userId,
  ],
  torrentDetails: (
    source: string,
    url: string,
    proxy: string,
  ): readonly ["torrent_details", string, string, string] => [
    "torrent_details",
    source,
    url,
    proxy,
  ],
  torrentSource: (id: number, infoHash: string): readonly ["torrent_source", number, string] => [
    "torrent_source",
    id,
    infoHash,
  ],
  anilistData: (): readonly ["anilist_data"] => ["anilist_data"],
  anilistStatistics: (userId: number | null): readonly ["anilist_statistics", number | null] => [
    "anilist_statistics",
    userId,
  ],
  anilistCheckAuth: (): readonly ["anilist_check_auth"] => ["anilist_check_auth"],
  anilistImportLists: (userId: number | null): readonly ["anilist_import_lists", number | null] => [
    "anilist_import_lists",
    userId,
  ],
  anilistBrowse: (tab: string): readonly ["anilist_browse", string] => ["anilist_browse", tab],
  anilistFollowing: (userId: number | null): readonly ["anilist_following", number | null] => [
    "anilist_following",
    userId,
  ],
  anilistSearch: (request: unknown): readonly ["anilist_search", unknown] => [
    "anilist_search",
    request,
  ],
  anilistSeasonAiring: (
    season: string,
    year: number,
    adult: boolean,
  ): readonly ["anilist_season_airing", string, number, 0 | 1] => [
    "anilist_season_airing",
    season,
    year,
    adult ? 1 : 0,
  ],
  anilistSeasonAiringPages: (
    season: string,
    year: number,
    adult: boolean,
  ): readonly ["anilist_season_airing_pages", string, number, 0 | 1] => [
    "anilist_season_airing_pages",
    season,
    year,
    adult ? 1 : 0,
  ],
  anilistSearchPages: (request: unknown): readonly ["anilist_search_pages", unknown] => [
    "anilist_search_pages",
    request,
  ],
  friendBundle: (id: number | null, manga = false) =>
    manga ? ["anilist_friend_bundle", id, "MANGA"] : ["anilist_friend_bundle", id],
  friendLists: (id: number | null): readonly ["anilist_friend_lists", number | null] => [
    "anilist_friend_lists",
    id,
  ],
  friendFavourites: (id: number | null): readonly ["anilist_friend_favourites", number | null] => [
    "anilist_friend_favourites",
    id,
  ],
  friendProfile: (id: number | null): readonly ["anilist_friend_profile", number | null] => [
    "anilist_friend_profile",
    id,
  ],
  friendScores: (
    id: number,
    friendsKey: string,
  ): readonly ["anime_friend_scores", number, string] => ["anime_friend_scores", id, friendsKey],
  activity: (ids: readonly number[]): readonly ["anilist_activity", ...number[]] => [
    "anilist_activity",
    ...ids,
  ],
  activityScope: (): readonly ["anilist_activity"] => ["anilist_activity"],
  siteNotifications: (): readonly ["anilist_site_notifications"] => ["anilist_site_notifications"],
  customLists: (): readonly ["anilist_custom_lists"] => ["anilist_custom_lists"],
  anilistListNames: (): readonly ["anilist_list_names"] => ["anilist_list_names"],

  anilistTrailer: (
    id: number | null,
    proxy: string,
  ): readonly ["anilist_trailer", number | null, string, "v2"] => [
    "anilist_trailer",
    id,
    proxy,
    "v2",
  ],
  torrentSearch: (
    source: string,
    query: string,
    request: number,
    page: number,
    sort: string | null,
    direction: string | null,
    proxy: string | undefined,
  ): readonly [
    "animeScraper",
    string,
    string,
    number,
    number,
    string | null,
    string | null,
    string,
  ] => ["animeScraper", source, query, request, page, sort, direction, proxy ?? ""],
  torrentSearchScope: (): readonly ["animeScraper"] => ["animeScraper"],
  torrentPoster: (
    pageUrl: string | null,
    source = "",
    proxy = "",
  ): readonly ["torrent_poster", string | null, string, string] => [
    "torrent_poster",
    pageUrl,
    source,
    proxy,
  ],
  coverResolve: (
    key: string,
    rejectedIds: number[] | null,
    learnedTitle: string | null,
    localTitle: string | null,
  ): readonly ["cover_resolve", string, number[] | null, string | null, string | null] => [
    "cover_resolve",
    key,
    rejectedIds,
    learnedTitle,
    localTitle,
  ],
  coverResolveScope: (coverKey: string): readonly ["cover_resolve", string] => [
    "cover_resolve",
    coverKey,
  ],
  searchSessions: (
    source: string,
    rutracker: string,
    nekobt: string,
    erai: string,
  ): readonly ["search_sessions", string, string, string, string] => [
    "search_sessions",
    source,
    rutracker,
    nekobt,
    erai,
  ],
  searchSessionsScope: (): readonly ["search_sessions"] => ["search_sessions"],
  hostStats: (): readonly ["host-stats"] => ["host-stats"],
  dhtStats: (): readonly ["dht-stats"] => ["dht-stats"],
  systemFonts: (): readonly ["system_fonts"] => ["system_fonts"],
  coverManualSearch: (query: string): readonly ["cover_manual_search", string] => [
    "cover_manual_search",
    query,
  ],
  scraperStatuses: (): readonly ["scraper-statuses"] => ["scraper-statuses"],
  appUpdates: (): readonly ["app-updates"] => ["app-updates"],
  releasesPoll: (): readonly ["anilist-releases"] => ["anilist-releases"],
  wallpaper: (id: string | null): readonly ["dither-wallpaper", string | null] => [
    "dither-wallpaper",
    id,
  ],
  wallpaperScope: (): readonly ["dither-wallpaper"] => ["dither-wallpaper"],
  extraFiles: (dir: string | null | undefined): readonly ["extra_files", string] => [
    "extra_files",
    dir ?? "",
  ],
  extraFilesScope: (): readonly ["extra_files"] => ["extra_files"],
  animeScreen: (id: number): readonly ["anime_screen", number] => ["anime_screen", id],
  animeCharacters: (id: number): readonly ["anime_characters", number] => ["anime_characters", id],
  characterDetail: (id: number): readonly ["character_detail", number] => ["character_detail", id],
  staffDetail: (
    id: number,
    key: string,
    pageParamName: "page" | "charPage",
  ): readonly ["staff_detail", number, string, "page" | "charPage"] => [
    "staff_detail",
    id,
    key,
    pageParamName,
  ],
  studioWorks: (id: number): readonly ["anilist_studio_works", number] => [
    "anilist_studio_works",
    id,
  ],
  shaders: (): readonly ["anime4k_shaders"] => ["anime4k_shaders"],
  upscaleConfig: (): readonly ["upscale_config"] => ["upscale_config"],
  upscaleSuggest: (filePath: string): readonly ["upscale_suggest", string] => [
    "upscale_suggest",
    filePath,
  ],
  upscaleEstimate: (
    filePath: string,
    opts: readonly string[],
  ): readonly ["upscale_estimate", string, ...string[]] => ["upscale_estimate", filePath, ...opts],
  summaryFfprobe: (): readonly ["summary_ffprobe"] => ["summary_ffprobe"],
  summaryVersion: (): readonly ["summary_version"] => ["summary_version"],
  summaryStorage: (): readonly ["settings_summary_storage"] => ["settings_summary_storage"],
  playerFileSearch: (
    query: string,
    extensions: readonly string[],
  ): readonly ["player-file-search", string, readonly string[]] => [
    "player-file-search",
    query,
    extensions,
  ],
  checkFfprobe: (): readonly ["check-ffprobe"] => ["check-ffprobe"],
  collectionData: (): readonly ["collection-data"] => ["collection-data"],
  cardsBootstrap: (): readonly ["cards-bootstrap"] => ["cards-bootstrap"],
  cardsShell: (): readonly ["cards-shell"] => ["cards-shell"],
  cardsShellScope: (): readonly ["cards-shell"] => ["cards-shell"],
  dailyGame: (day: string): readonly ["daily-game", string] => ["daily-game", day],
  dailyChronology: (day: string): readonly ["daily-chronology", string] => [
    "daily-chronology",
    day,
  ],
  dailyChronologyCovers: (ids: number[]): readonly ["daily-chronology-covers", number[]] => [
    "daily-chronology-covers",
    ids,
  ],
  dailyGameScope: (): readonly ["daily-game"] => ["daily-game"],
  dailyAnswer: (id: number): readonly ["daily-answer", number] => ["daily-answer", id],
  dailySearch: (query: string, proxy: string): readonly ["daily-search", string, string] => [
    "daily-search",
    query,
    proxy,
  ],
  dailySearchIndex: (): readonly ["daily-search-index"] => ["daily-search-index"],
  dailyCharactersSearchIndex: (): readonly ["daily-characters-search-index"] => [
    "daily-characters-search-index",
  ],
  dailyHistory: (): readonly ["daily-history"] => ["daily-history"],
  dailyHistoryFor: (day: string, mode: string): readonly ["daily-history", string, string] => [
    "daily-history",
    day,
    mode,
  ],
  cardsPacks: (proxy: string): readonly ["cards-packs", string] => ["cards-packs", proxy],
  cardsPacksScope: (): readonly ["cards-packs"] => ["cards-packs"],
  cardsCollection: (
    request: unknown,
    proxy: string,
  ): readonly ["cards-collection", unknown, string] => ["cards-collection", request, proxy],
  cardsCollectionInfinite: (
    request: unknown,
    proxy: string,
  ): readonly ["cards-collection", "infinite", unknown, string] => [
    "cards-collection",
    "infinite",
    request,
    proxy,
  ],
  cardsCollectionScope: (): readonly ["cards-collection"] => ["cards-collection"],
  cardsCardVariants: (
    kind: string,
    entityId: number,
  ): readonly ["cards-card-variants", string, number] => ["cards-card-variants", kind, entityId],
  cardsCardVariantsScope: (): readonly ["cards-card-variants"] => ["cards-card-variants"],
  cardsCardFavorite: (
    kind: string,
    entityId: number,
  ): readonly ["cards-card-favorite", string, number] => ["cards-card-favorite", kind, entityId],
  cardsGallery: (
    kind: string,
    entityId: number,
    proxy: string,
  ): readonly ["cards-gallery", string, number, string] => ["cards-gallery", kind, entityId, proxy],
  cardsCollections: (
    sort: string,
    sortDir: string,
    proxy: string,
  ): readonly ["cards-collections", string, string, string] => [
    "cards-collections",
    sort,
    sortDir,
    proxy,
  ],
  cardsCollectionsScope: (): readonly ["cards-collections"] => ["cards-collections"],
  cardsAnimeCollection: (
    animeId: number,
    kind: string,
    proxy: string,
  ): readonly ["cards-anime-collection", number, string, string] => [
    "cards-anime-collection",
    animeId,
    kind,
    proxy,
  ],
  cardsAnimeCollectionScope: (): readonly ["cards-anime-collection"] => ["cards-anime-collection"],
  cardsCollectionRoster: (
    mediaId: number,
    kind: string,
    page: number,
    proxy: string,
  ): readonly ["cards-collection-roster", number, string, number, string] => [
    "cards-collection-roster",
    mediaId,
    kind,
    page,
    proxy,
  ],
  cardsCollectionRosterScope: (): readonly ["cards-collection-roster"] => [
    "cards-collection-roster",
  ],
  cardsStarterStatus: (proxy: string): readonly ["cards-starter-status", string] => [
    "cards-starter-status",
    proxy,
  ],
  cardsStarterStatusScope: (): readonly ["cards-starter-status"] => ["cards-starter-status"],
  cardsStats: (): readonly ["cards-stats"] => ["cards-stats"],
  cardsGifts: (): readonly ["cards-gifts"] => ["cards-gifts"],
  cardsGiftsScope: (): readonly ["cards-gifts"] => ["cards-gifts"],
  cardsUnread: (
    packsSince: number,
    cardsSince: number,
  ): readonly ["cards-unread", number, number] => ["cards-unread", packsSince, cardsSince],
  cardsUnreadScope: (): readonly ["cards-unread"] => ["cards-unread"],
};
