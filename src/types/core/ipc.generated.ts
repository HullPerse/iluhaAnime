import type {
  AnimeCollectionPage,
  CardGallery,
  CardGiftClaimInput,
  CardPackRow,
  CardsBootstrap,
  CardsSeen,
  CardsShell,
  CardsStats,
  CardsUnread,
  CollectionItem,
  CollectionPage,
  CollectionRosterPage,
  CollectionShelfItem,
  CollectionShelfSort,
  CreateGiftInput,
  CreatedGift,
  DustCardInput,
  DustResult,
  GiftCard,
  GiftDeleteResult,
  GiftItem,
  GrantResult,
  PackOpening,
  PackPreparation,
  PurchaseResult,
  StarterStatus,
} from "@/types/api/cards";
import type {
  DailyBootstrap,
  DailyChronologyView,
  DailyFramesView,
  DailyGuessView,
  DailyHistoryItem,
  DailyMode,
  DailyOpGuessView,
  DailyOpView,
  DailySearchEntry,
} from "@/types/api/daily";

export type RegisteredCommandName =
  | "add_torrent_tracker"
  | "anilist_avatar"
  | "anilist_login"
  | "anilist_logout"
  | "anime_lib_constants"
  | "anime_lib_episodes"
  | "anime_lib_players"
  | "anime_lib_random"
  | "anime_lib_search"
  | "anime_lib_stream_sources"
  | "anime_lib_title"
  | "anime_lib_watch_key"
  | "animelib_account"
  | "animelib_finish_webview_login"
  | "animelib_test_connection"
  | "animelib_token_clear"
  | "animelib_token_save"
  | "animelib_webview_login"
  | "asurascansmy_check_session"
  | "asurascansmy_finish_webview_login"
  | "asurascansmy_logout"
  | "asurascansmy_webview_login"
  | "cancel_anime_prefetch"
  | "cancel_episode_sections"
  | "cancel_upscale"
  | "capture_screenshot"
  | "cards_ack_prepared_packs"
  | "cards_anime_collection"
  | "cards_bootstrap"
  | "cards_buy_pack"
  | "cards_card_favorite"
  | "cards_card_variants"
  | "cards_claim_gift"
  | "cards_claim_pack_card"
  | "cards_collection"
  | "cards_collection_roster"
  | "cards_collections"
  | "cards_create_gift"
  | "cards_delete_gift"
  | "cards_dust"
  | "cards_gallery"
  | "cards_gifts"
  | "cards_grant_starter"
  | "cards_mark_gift_claimed"
  | "cards_mark_seen"
  | "cards_open_pack"
  | "cards_packs"
  | "cards_prepare_packs"
  | "cards_reset_collection"
  | "cards_set_card_favorite"
  | "cards_set_card_variant"
  | "cards_set_preferred_image"
  | "cards_shell"
  | "cards_starter_status"
  | "cards_stats"
  | "cards_unread"
  | "check_anilist_auth"
  | "check_erai_session"
  | "check_ffprobe"
  | "check_gpu_encoders"
  | "check_nekobt_session"
  | "check_realcugan"
  | "check_rife"
  | "check_rutracker_session"
  | "clear_manga_page_cache"
  | "clear_partial_leftovers"
  | "clear_remote_image_cache"
  | "clear_unified_index_scope"
  | "collect_repro_bundle"
  | "convert_video"
  | "copy_screenshot"
  | "create_torrent_from_folder"
  | "daily_characters_play"
  | "daily_characters_portrait"
  | "daily_characters_search_index"
  | "daily_chronology_covers"
  | "daily_chronology_play"
  | "daily_game_bootstrap"
  | "daily_game_guess"
  | "daily_game_guess_audio"
  | "daily_game_guess_op"
  | "daily_game_history"
  | "daily_game_prepare"
  | "daily_game_prepare_audio"
  | "daily_game_prepare_op"
  | "daily_game_reset"
  | "daily_game_reveal_frames"
  | "daily_game_search_index"
  | "daily_game_skip"
  | "daily_game_skip_audio"
  | "daily_game_skip_op"
  | "daily_test_proxy"
  | "default_anime4k_shaders"
  | "delete_anilist_entry"
  | "delete_app_cache"
  | "delete_dither_image"
  | "delete_unified_index_entry"
  | "delete_user_image"
  | "detect_episode_sections"
  | "discard_screenshot"
  | "discord_presence_clear"
  | "discord_presence_configure"
  | "discord_presence_set"
  | "download_ffmpeg"
  | "download_realcugan"
  | "download_remote_image"
  | "download_rife"
  | "emoji_list"
  | "erai_finish_webview_login"
  | "erai_logout"
  | "erai_open_page"
  | "erai_webview_login"
  | "estimate_upscale_time"
  | "export_torrent_file"
  | "fetch_remote_image"
  | "fetch_remote_images"
  | "fetch_torrent_bytes"
  | "get_anilist_activity"
  | "get_anilist_bootstrap"
  | "get_anilist_cache_stats"
  | "get_anilist_custom_lists"
  | "get_anilist_filter_page"
  | "get_anilist_following"
  | "get_anilist_friend_bundle"
  | "get_anilist_friend_scores"
  | "get_anilist_lists"
  | "get_anilist_manga_overview"
  | "get_anilist_notifications"
  | "get_anilist_profile"
  | "get_anilist_statistics"
  | "get_anime_by_id"
  | "get_anime_by_ids"
  | "get_anime_characters"
  | "get_anime_franchise"
  | "get_anime_full"
  | "get_anime_recommendations"
  | "get_anime_staff"
  | "get_anime_stills"
  | "get_anime_streaming_episodes"
  | "get_anime_trailer"
  | "get_app_cache"
  | "get_character_detail"
  | "get_database_status"
  | "get_dht_stats"
  | "get_dither_image"
  | "get_dither_images"
  | "get_favourite_overview"
  | "get_favourites"
  | "get_host_stats"
  | "get_profile_recommendations"
  | "get_remote_images_stats"
  | "get_running_torrent_files"
  | "get_running_torrent_files_batch"
  | "get_spotlight_page"
  | "get_staff_characters"
  | "get_torrent_details"
  | "get_torrent_diagnostics"
  | "get_torrent_info"
  | "get_torrent_info_from_file"
  | "get_torrent_limits"
  | "get_torrent_poster"
  | "get_torrent_source"
  | "get_user_image"
  | "get_video_cache_stats"
  | "get_video_card"
  | "import_dither_image"
  | "import_screenshot"
  | "import_user_image"
  | "kickassanime_episodes"
  | "kickassanime_players"
  | "kickassanime_search"
  | "kickassanime_stream_sources"
  | "kickassanime_test_connection"
  | "kickassanime_title"
  | "list_anime4k_shaders"
  | "list_dither_image_meta"
  | "list_learning_stats"
  | "list_partial_leftovers"
  | "list_system_fonts"
  | "list_torrents"
  | "list_user_images"
  | "manga_cached_details"
  | "manga_catalog"
  | "manga_catalog_filters"
  | "manga_cover_fetch"
  | "manga_details"
  | "manga_history_clear"
  | "manga_history_list"
  | "manga_library"
  | "manga_library_favourite"
  | "manga_library_remove"
  | "manga_library_save"
  | "manga_novel_image"
  | "manga_novel_open"
  | "manga_novel_position"
  | "manga_page_cache_stats"
  | "manga_page_fetch"
  | "manga_read_keys"
  | "manga_reader_open"
  | "manga_refresh_chapters"
  | "manga_search"
  | "manga_search_meta"
  | "manga_set_chapters_read"
  | "manga_source_enable"
  | "manga_source_test_proxy"
  | "manga_sources_list"
  | "manga_status_create"
  | "manga_status_manage"
  | "manga_track_open"
  | "manga_track_position"
  | "move_player_torrent"
  | "nekobt_logout"
  | "nekobt_set_api_key"
  | "network_diagnose"
  | "network_probe"
  | "news_anime_link"
  | "news_feed"
  | "open_magnet"
  | "optimize_unified_index"
  | "pause_torrent"
  | "ping"
  | "player_append_files"
  | "player_apply_batch"
  | "player_apply_file_state"
  | "player_apply_file_tracks"
  | "player_close_window"
  | "player_command"
  | "player_destroy"
  | "player_diagnostics"
  | "player_eof_mode"
  | "player_get_property"
  | "player_init"
  | "player_insert_files"
  | "player_load"
  | "player_load_watch"
  | "player_loupe"
  | "player_loupe_bounds"
  | "player_open"
  | "player_open_native_hls"
  | "player_open_native_local"
  | "player_open_native_url"
  | "player_open_stream"
  | "player_playlist_entries"
  | "player_prewarm"
  | "player_release_prewarm"
  | "player_restart"
  | "player_save_frame"
  | "player_save_watch"
  | "player_set_property"
  | "player_set_readahead"
  | "player_set_video_margin_ratio"
  | "player_shader_path"
  | "player_take_pending_open"
  | "prefetch_anime_relations"
  | "prefetch_episode_sections"
  | "preview_player_torrent_move"
  | "preview_upscale_frames"
  | "prune_unified_index_scope"
  | "put_app_cache"
  | "read_file_bytes"
  | "rebuild_file_index"
  | "recheck_paused_torrent"
  | "recheck_torrent"
  | "record_unified_index_action"
  | "record_unified_index_value_action"
  | "recycle_player_folder_files"
  | "recycle_player_torrent_files"
  | "redownload_file"
  | "refresh_file_index"
  | "remove_ffmpeg"
  | "remove_file_index_root"
  | "remove_realcugan"
  | "remove_rife"
  | "remove_torrent"
  | "remove_torrent_tracker"
  | "report_startup"
  | "reset_sqlite_data"
  | "resume_torrent"
  | "rutracker_finish_webview_login"
  | "rutracker_get_magnet"
  | "rutracker_get_torrent_bytes"
  | "rutracker_login"
  | "rutracker_logout"
  | "rutracker_set_cookies"
  | "rutracker_webview_login"
  | "save_anilist_entry"
  | "save_cached_image"
  | "save_created_torrent"
  | "save_poster_bytes"
  | "save_screenshot"
  | "save_session_config"
  | "scan_extra_files"
  | "scan_sidecar_tracks"
  | "scan_video_folder"
  | "scan_video_folders"
  | "scan_video_folders_indexed"
  | "scraper_reset_source"
  | "scraper_source_statuses"
  | "search_anilist"
  | "search_anilist_by_genre"
  | "search_anilist_by_studio"
  | "search_anilist_by_tag"
  | "search_erairaws"
  | "search_file_index"
  | "search_nekobt"
  | "search_nyaa"
  | "search_rutracker"
  | "search_sukebei"
  | "search_unified_index"
  | "set_file_priority"
  | "set_global_speed_limits"
  | "set_notification_settings"
  | "set_sequential_download"
  | "set_torrent_alias"
  | "set_torrent_download_order"
  | "set_torrent_limits"
  | "set_torrent_source"
  | "set_window_chrome"
  | "show_toast"
  | "start_torrent_download"
  | "start_torrent_download_from_file"
  | "start_watching_folders"
  | "stop_watching_folders"
  | "stream_history_clear"
  | "stream_history_for_anime"
  | "stream_history_progress"
  | "stream_history_progress_many"
  | "stream_history_recent"
  | "stream_history_record"
  | "stream_prefs_get"
  | "stream_prefs_save"
  | "stream_warm"
  | "suggest_upscale_preset"
  | "sync_franchise_to_index"
  | "take_pending_deep_links"
  | "test_anilist_connection"
  | "test_source_connection"
  | "toggle_activity_like"
  | "toggle_anilist_manga_favourite"
  | "toggle_favourite"
  | "toggle_favourite_character"
  | "toggle_favourite_staff"
  | "torrent_listen_port"
  | "update_dither_image_data"
  | "update_file_index_paths"
  | "update_torrent_only_files"
  | "upscale_video"
  | "upsert_unified_index";

interface CardsGalleryArgs {
  kind: CollectionItem["kind"];
  entityId: number;
  proxyUrl?: string | null;
}

interface CardsSetPreferredImageArgs {
  kind: CollectionItem["kind"];
  entityId: number;
  imageUrl?: string | null;
}

interface CardsCardArgs {
  kind: CollectionItem["kind"];
  entityId: number;
}

interface CardsSetCardFavoriteArgs extends CardsCardArgs {
  favorite: boolean;
}

interface CardsSetCardVariantArgs extends CardsCardArgs {
  variant: CollectionItem["variant"];
}

interface CardsCollectionArgs {
  kind: CollectionItem["kind"] | null;
  rarity: CollectionItem["rarity"] | null;
  variant: CollectionItem["variant"] | null;
  sort: CollectionShelfSort | "variant" | null;
  sortDir: "asc" | "desc" | null;
  query: string | null;
  page: number;
  pageSize: number;
  proxyUrl?: string | null;
}

interface CardsProxyArgs {
  proxyUrl?: string | null;
}

interface CardsOpenPackArgs extends CardsProxyArgs {
  packId: string;
}

interface CardsClaimPackCardArgs {
  packId: string;
  slot: number;
}

interface CardsCollectionsArgs extends CardsProxyArgs {
  sort: CollectionShelfSort;
  sortDir: "asc" | "desc";
}

interface CardsAnimeCollectionArgs extends CardsProxyArgs {
  animeId: number;
  kind: "anime" | "manga";
}

interface CardsCollectionRosterArgs extends CardsProxyArgs {
  mediaId: number;
  kind: "anime" | "manga";
  page: number;
}

interface CardsUnreadArgs {
  packsSince: number;
  cardsSince: number;
}

interface CardsMarkSeenArgs {
  tab: "packs" | "album";
  at?: number;
}

interface CardsBuyPackArgs extends CardsProxyArgs {
  packKind: string;
}

interface CardsGrantStarterArgs extends CardsProxyArgs {
  userId: number;
}

interface CardsGiftArgs {
  giftId: string;
}

export interface CardsClient {
  cardsBootstrap(): Promise<CardsBootstrap>;
  cardsShell(): Promise<CardsShell>;
  cardsMarkSeen(args: CardsMarkSeenArgs): Promise<CardsSeen>;
  cardsPacks(): Promise<CardPackRow[]>;
  cardsPreparePacks(args: CardsProxyArgs & { retryFailed?: boolean }): Promise<PackPreparation>;
  cardsAckPreparedPacks(): Promise<number>;
  cardsOpenPack(args: CardsOpenPackArgs): Promise<PackOpening>;
  cardsClaimPackCard(args: CardsClaimPackCardArgs): Promise<PackOpening>;
  cardsCollection(args: CardsCollectionArgs): Promise<CollectionPage>;
  cardsResetCollection(): Promise<number>;
  cardsCollections(args: CardsCollectionsArgs): Promise<CollectionShelfItem[]>;
  cardsCardVariants(args: CardsCardArgs): Promise<CollectionItem[]>;
  cardsGallery(args: CardsGalleryArgs): Promise<CardGallery>;
  cardsSetPreferredImage(args: CardsSetPreferredImageArgs): Promise<number>;
  cardsSetCardVariant(args: CardsSetCardVariantArgs): Promise<number>;
  cardsCardFavorite(args: CardsCardArgs): Promise<boolean>;
  cardsSetCardFavorite(args: CardsSetCardFavoriteArgs): Promise<boolean>;
  cardsAnimeCollection(args: CardsAnimeCollectionArgs): Promise<AnimeCollectionPage>;
  cardsCollectionRoster(args: CardsCollectionRosterArgs): Promise<CollectionRosterPage>;
  cardsUnread(args: CardsUnreadArgs): Promise<CardsUnread>;
  cardsStats(): Promise<CardsStats>;
  cardsDust(args: DustCardInput): Promise<DustResult>;
  cardsBuyPack(args: CardsBuyPackArgs): Promise<PurchaseResult>;
  cardsStarterStatus(args: CardsProxyArgs): Promise<StarterStatus>;
  cardsGrantStarter(args: CardsGrantStarterArgs): Promise<GrantResult>;
  cardsCreateGift(args: CreateGiftInput): Promise<CreatedGift>;
  cardsClaimGift(args: CardGiftClaimInput): Promise<GiftCard[]>;
  cardsGifts(): Promise<GiftItem[]>;
  cardsMarkGiftClaimed(args: CardsGiftArgs): Promise<GiftItem>;
  cardsDeleteGift(args: CardsGiftArgs): Promise<GiftDeleteResult>;
}

interface DailyPrepareArgs {
  day: string;
  mode: DailyMode;
  proxyUrl?: string | null;
}

interface DailyDayArgs {
  day: string;
}

interface DailyClipArgs {
  day: string;
  mediaId: number;
  proxyUrl?: string | null;
}

interface DailyGuessArgs extends DailyPrepareArgs {
  mediaId: number;
}

interface DailySkipArgs extends DailyPrepareArgs {}

interface DailyHistoryArgs {
  day: string;
  mode: string;
  limit: number;
}

export interface DailyClient {
  bootstrap(args: DailyDayArgs): Promise<DailyBootstrap>;
  chronology(args: DailyDayArgs & { slots: (number | null)[] | null; submit: boolean }): Promise<DailyChronologyView>;
  chronologyCovers(args: { ids: number[]; proxyUrl: string | null }): Promise<Record<string, string>>;
  searchIndex(): Promise<DailySearchEntry[]>;
  prepare(args: DailyPrepareArgs): Promise<DailyFramesView>;
  revealFrames(args: DailyDayArgs & CardsProxyArgs): Promise<DailyFramesView>;
  prepareOp(args: DailyDayArgs & CardsProxyArgs): Promise<DailyOpView>;
  prepareAudio(args: DailyDayArgs & CardsProxyArgs): Promise<DailyOpView>;
  guessAudio(args: DailyClipArgs): Promise<DailyOpGuessView>;
  skipAudio(args: DailyDayArgs): Promise<DailyOpGuessView>;
  guessOp(args: DailyClipArgs): Promise<DailyOpGuessView>;
  skipOp(args: DailyDayArgs): Promise<DailyOpGuessView>;
  guess(args: DailyGuessArgs): Promise<DailyGuessView>;
  skip(args: DailySkipArgs): Promise<DailyGuessView>;
  history(args: DailyHistoryArgs): Promise<DailyHistoryItem[]>;
  reset(): Promise<void>;
}

const proxy = (proxyUrl: string | null | undefined): Record<string, string> =>
  proxyUrl ? { proxyUrl } : {};

export function createCardsClient(
  call: <T>(command: RegisteredCommandName, args?: Record<string, unknown>) => Promise<T>
): CardsClient {
  return {
    cardsBootstrap: () => call<CardsBootstrap>("cards_bootstrap"),
    cardsShell: () => call<CardsShell>("cards_shell"),
    cardsMarkSeen: (args) =>
      call<CardsSeen>(
        "cards_mark_seen",
        args.at === undefined ? { tab: args.tab } : { tab: args.tab, at: args.at }
      ),
    cardsPacks: () => call<CardPackRow[]>("cards_packs"),
    cardsPreparePacks: (args) =>
      call<PackPreparation>("cards_prepare_packs", { ...proxy(args.proxyUrl), retryFailed: args.retryFailed ?? false }),
    cardsAckPreparedPacks: () => call<number>("cards_ack_prepared_packs"),
    cardsOpenPack: (args) =>
      call<PackOpening>("cards_open_pack", {
        packId: args.packId,
        ...proxy(args.proxyUrl),
      }),
    cardsClaimPackCard: (args) =>
      call<PackOpening>("cards_claim_pack_card", {
        packId: args.packId,
        slot: args.slot,
      }),
    cardsCollection: (args) =>
      call<CollectionPage>("cards_collection", {
        kind: args.kind,
        rarity: args.rarity,
        variant: args.variant,
        sort: args.sort,
        sortDir: args.sortDir,
        query: args.query,
        page: args.page,
        pageSize: args.pageSize,
        ...proxy(args.proxyUrl),
      }),
    cardsResetCollection: () => call<number>("cards_reset_collection"),
    cardsCollections: (args) =>
      call<CollectionShelfItem[]>("cards_collections", {
        sort: args.sort,
        sortDir: args.sortDir,
        ...proxy(args.proxyUrl),
      }),
    cardsCardVariants: (args) =>
      call<CollectionItem[]>("cards_card_variants", {
        kind: args.kind,
        entityId: args.entityId,
      }),
    cardsGallery: (args) =>
      call<CardGallery>("cards_gallery", {
        kind: args.kind,
        entityId: args.entityId,
        ...proxy(args.proxyUrl),
      }),
    cardsSetPreferredImage: (args) =>
      call<number>("cards_set_preferred_image", {
        kind: args.kind,
        entityId: args.entityId,
        imageUrl: args.imageUrl ?? null,
      }),
    cardsSetCardVariant: (args) =>
      call<number>("cards_set_card_variant", {
        kind: args.kind,
        entityId: args.entityId,
        variant: args.variant,
      }),
    cardsCardFavorite: (args) =>
      call<boolean>("cards_card_favorite", {
        kind: args.kind,
        entityId: args.entityId,
      }),
    cardsSetCardFavorite: (args) =>
      call<boolean>("cards_set_card_favorite", {
        kind: args.kind,
        entityId: args.entityId,
        favorite: args.favorite,
      }),
    cardsAnimeCollection: (args) =>
      call<AnimeCollectionPage>("cards_anime_collection", {
        animeId: args.animeId,
        kind: args.kind,
        ...proxy(args.proxyUrl),
      }),
    cardsCollectionRoster: (args) =>
      call<CollectionRosterPage>("cards_collection_roster", {
        mediaId: args.mediaId,
        kind: args.kind,
        page: args.page,
        ...proxy(args.proxyUrl),
      }),
    cardsUnread: (args) =>
      call<CardsUnread>("cards_unread", {
        packsSince: args.packsSince,
        cardsSince: args.cardsSince,
      }),
    cardsStats: () => call<CardsStats>("cards_stats"),
    cardsDust: (args) =>
      call<DustResult>("cards_dust", {
        kind: args.kind,
        entityId: args.entityId,
        rarity: args.rarity,
        variant: args.variant,
      }),
    cardsBuyPack: (args) =>
      call<PurchaseResult>("cards_buy_pack", { packKind: args.packKind, ...proxy(args.proxyUrl) }),
    cardsStarterStatus: (args) =>
      call<StarterStatus>("cards_starter_status", proxy(args.proxyUrl)),
    cardsGrantStarter: (args) =>
      call<GrantResult>("cards_grant_starter", {
        userId: args.userId,
        ...proxy(args.proxyUrl),
      }),
    cardsCreateGift: (args) =>
      call<CreatedGift>("cards_create_gift", {
        kind: args.kind,
        entityId: args.entityId,
      }),
    cardsClaimGift: (args) => {
      const payload =
        args.cards && args.cards.length > 0
          ? {
              giftId: args.giftId,
              kind: args.kind,
              entityId: args.entityId,
              cards: args.cards,
            }
          : {
              giftId: args.giftId,
              kind: args.kind,
              entityId: args.entityId,
              rarity: args.rarity,
              variant: args.variant,
              value: args.value,
            };

      return call<GiftCard[]>("cards_claim_gift", payload);
    },
    cardsGifts: () => call<GiftItem[]>("cards_gifts"),
    cardsMarkGiftClaimed: (args) =>
      call<GiftItem>("cards_mark_gift_claimed", { giftId: args.giftId }),
    cardsDeleteGift: (args) =>
      call<GiftDeleteResult>("cards_delete_gift", { giftId: args.giftId }),
  };
}

export function createDailyClient(
  call: <T>(command: RegisteredCommandName, args?: Record<string, unknown>) => Promise<T>
): DailyClient {
  return {
    bootstrap: (args) => call<DailyBootstrap>("daily_game_bootstrap", { day: args.day }),
    chronology: (args) => call<DailyChronologyView>("daily_chronology_play", { ...args }),
    chronologyCovers: (args) =>
      call<Record<string, string>>("daily_chronology_covers", { ...args }),
    searchIndex: () => call<DailySearchEntry[]>("daily_game_search_index"),
    prepare: (args) =>
      call<DailyFramesView>("daily_game_prepare", {
        day: args.day,
        mode: args.mode,
        ...proxy(args.proxyUrl),
      }),
    revealFrames: (args) =>
      call<DailyFramesView>("daily_game_reveal_frames", {
        day: args.day,
        ...proxy(args.proxyUrl),
      }),
    prepareOp: (args) =>
      call<DailyOpView>("daily_game_prepare_op", {
        day: args.day,
        ...proxy(args.proxyUrl),
      }),
    prepareAudio: (args) =>
      call<DailyOpView>("daily_game_prepare_audio", {
        day: args.day,
        ...proxy(args.proxyUrl),
      }),
    guessAudio: (args) =>
      call<DailyOpGuessView>("daily_game_guess_audio", {
        day: args.day,
        mediaId: args.mediaId,
        ...proxy(args.proxyUrl),
      }),
    skipAudio: (args) => call<DailyOpGuessView>("daily_game_skip_audio", { day: args.day }),
    guessOp: (args) =>
      call<DailyOpGuessView>("daily_game_guess_op", {
        day: args.day,
        mediaId: args.mediaId,
        ...proxy(args.proxyUrl),
      }),
    skipOp: (args) => call<DailyOpGuessView>("daily_game_skip_op", { day: args.day }),
    guess: (args) =>
      call<DailyGuessView>("daily_game_guess", {
        day: args.day,
        mode: args.mode,
        mediaId: args.mediaId,
        ...proxy(args.proxyUrl),
      }),
    skip: (args) =>
      call<DailyGuessView>("daily_game_skip", {
        day: args.day,
        mode: args.mode,
        ...proxy(args.proxyUrl),
      }),
    history: (args) =>
      call<DailyHistoryItem[]>("daily_game_history", {
        day: args.day,
        mode: args.mode,
        limit: args.limit,
      }),
    reset: () => call<void>("daily_game_reset"),
  };
}
