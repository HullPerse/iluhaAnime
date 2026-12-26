import { attemptSync } from "@hullperse/hp_utils/attempt";

export function isNetworkMedia(path: string): boolean {
  return /^https?:\/\//i.test(path);
}

export function parseMediaUrl(value: string): string | null {
  const text = value.trim();

  if (
    text.length > 8192 ||
    [...text].some((char) => {
      const code = char.codePointAt(0) ?? 0;

      return code <= 32 || code === 127;
    })
  )
    return null;
  const [url] = attemptSync(() => new URL(text));

  if (!url || !isNetworkMedia(url.href) || url.username || url.password) return null;

  return url.href;
}
