export type NewsBlockKind = "paragraph" | "quote";

export type NewsAttachmentKind = "image" | "youtube" | "vk";

export type NewsReaderMode =
  | { kind: "post" }
  | { kind: "image"; images: readonly string[]; index: number }
  | { kind: "youtube"; youtubeId: string }
  | { kind: "vk"; url: string; pageUrl: string };

export interface NewsRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  href?: string;
}

export interface NewsBlock {
  kind: NewsBlockKind;
  runs: NewsRun[];
}

export interface NewsPage {
  items: NewsItem[];
  page: number;
  hasMore: boolean;
}

export interface NewsAttachment {
  kind: NewsAttachmentKind;
  previewUrl: string;
  fullUrl?: string;
  embedUrl?: string;
  pageUrl?: string;
}

export interface NewsItem {
  id: number;
  title: string;
  createdAt: string;
  siteUrl: string;
  blocks: NewsBlock[];
  attachments: NewsAttachment[];
  linkedAnimeId?: number;
}

export interface NewsAnimeLink {
  anilistId: number;
  malId: number;
}
