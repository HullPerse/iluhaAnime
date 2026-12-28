import { isSubtitleVariant, variantOf } from "@/lib/player/stream.helpers.utils";
import type { StreamPrefs, StreamVariant } from "@/types/player/stream";

export function emptyPrefs(sourceId: string, mediaId: string): StreamPrefs {
  return {
    sourceId,
    mediaId,
    variantId: "",
    subVariantId: "",
    activeKind: "voice",
    quality: "",
    audioLang: "",
    subLang: "",
    subEnabled: true,
  };
}

export function isNativeVariant(variant: StreamVariant): boolean {
  return variant.player === "Animelib";
}

export function preferNativeVariants(variants: StreamVariant[]): StreamVariant[] {
  const keyOf = (variant: StreamVariant) => `${variant.id}:${variant.language ?? ""}`;
  const nativeByTeam = new Map(
    variants.filter(isNativeVariant).map((variant) => [keyOf(variant), variant]),
  );

  if (nativeByTeam.size === 0) return variants;
  const seen = new Set<string>();
  const preferred: StreamVariant[] = [];

  for (const variant of variants) {
    const key = keyOf(variant);
    const native = nativeByTeam.get(key);

    if (!native) {
      preferred.push(variant);
      continue;
    }

    if (seen.has(key)) continue;
    seen.add(key);
    preferred.push(native);
  }

  return preferred;
}

/**
 * Choose the stream a title opens with. The remembered voice-over is used
 * unless the title was last opened with its subtitle release. Legacy records
 * that stored a subtitle row in `variantId` are treated as a voice-over miss,
 * so the title falls back to the first real voice-over instead of opening
 * without audio.
 */
export function pickTitleVariant(
  variants: StreamVariant[],
  prefs: Pick<StreamPrefs, "variantId" | "subVariantId" | "activeKind"> | null,
): StreamVariant | null {
  const preferred = preferNativeVariants(variants);

  if (preferred.length === 0) return null;
  const voices = preferred.filter((variant) => !isSubtitleVariant(variant));
  const subtitles = preferred.filter(isSubtitleVariant);

  if (prefs?.activeKind === "sub" && prefs.subVariantId) {
    const subtitle = pickVariant(subtitles, { variantId: prefs.subVariantId });

    if (subtitle) return subtitle;
  }

  if (voices.length > 0) {
    return pickVariant(voices, prefs ? { variantId: prefs.variantId } : null);
  }

  return pickVariant(preferred, prefs);
}

/**
 * Repair a record written before voice-over and subtitle streams were kept
 * apart: a subtitle row in `variantId` moves to `subVariantId` and the title
 * opens with a voice-over again.
 */
export function normalizeTitlePrefs(
  prefs: StreamPrefs | null,
  variants: StreamVariant[],
): StreamPrefs | null {
  if (!prefs || !prefs.variantId) return prefs;
  const remembered = variantOf(preferNativeVariants(variants), prefs.variantId);

  if (!remembered || !isSubtitleVariant(remembered)) return prefs;

  return {
    ...prefs,
    subVariantId: prefs.subVariantId || prefs.variantId,
    variantId: "",
    activeKind: "voice",
  };
}

export function pickVariant(
  variants: StreamVariant[],
  prefs: Pick<StreamPrefs, "variantId"> | null,
): StreamVariant | null {
  const preferred = preferNativeVariants(variants);

  if (preferred.length === 0) return null;

  if (prefs?.variantId) {
    const exact = preferred.find(
      (variant) => `${variant.player}:${variant.id}` === prefs.variantId,
    );

    if (exact) return exact;
    const teamId = prefs.variantId.split(":").at(-1);
    const sameTeam = preferred.find((variant) => variant.id === teamId);

    if (sameTeam) return sameTeam;
    const player = prefs.variantId.split(":")[0];
    const samePlayer = preferred.find((variant) => variant.player === player);

    if (samePlayer) return samePlayer;
  }

  return preferred[0];
}

export function withVariant(prefs: StreamPrefs, variant: StreamVariant): StreamPrefs {
  return {
    ...prefs,
    variantId: `${variant.player}:${variant.id}`,
    activeKind: "voice",
  };
}

export function withSubVariant(prefs: StreamPrefs, variant: StreamVariant): StreamPrefs {
  return {
    ...prefs,
    subVariantId: `${variant.player}:${variant.id}`,
    activeKind: "sub",
  };
}

export function withQuality(prefs: StreamPrefs, quality: string): StreamPrefs {
  return { ...prefs, quality };
}

export function withTrack(
  prefs: StreamPrefs,
  kind: "audio" | "sub",
  language: string,
): StreamPrefs {
  return kind === "audio"
    ? { ...prefs, audioLang: language }
    : { ...prefs, subLang: language, subEnabled: language !== "no" };
}
