import { characterPortrait } from "@/api/characters.api";
import { useAppQuery } from "@/hooks/app.query.hook";
import { effectiveProxyUrl } from "@/lib/core/system/proxy.utils";
import { settingsAtoms } from "@/store/settings.store";

export function ResultPortrait({ day, index, name }: { day: string; index: number; name: string }) {
  const portrait = useAppQuery("static", {
    queryKey: ["daily-character-portrait", day, index],
    queryFn: () =>
      characterPortrait(day, index, effectiveProxyUrl(null, settingsAtoms.anilistProxyUrl.get())),
    retry: false,
    gcTime: 60_000,
  });

  if (!portrait.data) return <span className="daily-character-result-placeholder" aria-hidden />;

  return <img className="daily-character-result-portrait" src={portrait.data} alt={name} />;
}
