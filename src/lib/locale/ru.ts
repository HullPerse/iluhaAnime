import type { RuDictionary } from "@/types/core/ru";

export type { RuDictionary };
import anilist from "@/lib/locale/ru/anilist.locale";
import collection from "@/lib/locale/ru/collection.locale";
import common from "@/lib/locale/ru/common.locale";
import discord from "@/lib/locale/ru/discord.locale";
import news from "@/lib/locale/ru/news.locale";
import keyboard from "@/lib/locale/ru/keyboard.locale";
import manga from "@/lib/locale/ru/manga.locale";
import player from "@/lib/locale/ru/player.locale";
import screenshot from "@/lib/locale/ru/screenshot.locale";
import search from "@/lib/locale/ru/search.locale";
import settings from "@/lib/locale/ru/settings.locale";
import torrent from "@/lib/locale/ru/torrent.locale";
import updater from "@/lib/locale/ru/updater.locale";

const ru = {
  ...anilist,
  ...common,
  ...keyboard,
  ...collection,
  ...discord,
  ...manga,
  ...news,
  ...player,
  ...screenshot,
  ...search,
  ...settings,
  ...torrent,
  ...updater,
};

export default ru;
