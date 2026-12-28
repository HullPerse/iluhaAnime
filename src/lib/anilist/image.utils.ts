export function isAniListPlaceholder(src: string | null | undefined): boolean {
  return /^https?:\/\/s\d+\.anilist\.co\/file\/anilistcdn\/(?:(?:character|staff)\/(?:large|medium)\/default\.jpg|user\/avatar\/(?:large|medium)\/default\.png)(?:[?#].*)?$/.test(
    src ?? "",
  );
}
