import { attemptSync } from "@hullperse/hp_utils/attempt";

export function isNetworkMedia(path: string): boolean {
  return /^https?:\/\//i.test(path);
}

export function parseMediaUrl(value: string): string | null {
  const text = value.trim();

  const condition =
    text.length > 8192 ||
    Array.from(text).some((char) => {
      const code = char.codePointAt(0) ?? 0;

      return code <= 32 || code === 127;
    });

  if (condition) {
    return null;
  }
  const [url] = attemptSync(() => new URL(text));

  const condition2 = !url || !isNetworkMedia(url.href) || url.username || url.password;

  if (condition2) return null;

  return url.href;
}
