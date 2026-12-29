import { usePlayerEnvironment } from "@/hooks/player/environment.hook";
import { usePlayerChrome } from "@/hooks/player/chrome.hook";
import { usePlayerEventBridge } from "@/hooks/player/events/bridge.hook";
import { usePlayerInput } from "@/hooks/player/input.hook";
import { usePlayerInteractions } from "@/hooks/player/interactions.hook";
import { usePlayerLoadBridge } from "@/hooks/player/load.hook";
import { usePlayerMenu } from "@/hooks/player/menu.hook";
import { usePlayerPlayback } from "@/hooks/player/playback.hook";
import { usePlayerShortcuts } from "@/hooks/player/shortcuts.hook";
import { usePlayerState } from "@/hooks/player/state.hook";

export function usePlayerModel() {
  const state = usePlayerState();
  const env = usePlayerEnvironment({ state });
  const playback = usePlayerPlayback({ state, env });
  const load = usePlayerLoadBridge({ state, env, playback });
  usePlayerEventBridge({ state, env, playback, load });
  const interactions = usePlayerInteractions({ state, env, playback });
  const shortcuts = usePlayerShortcuts({ state, env, playback, interactions });
  const menu = usePlayerMenu({ state, env, playback, interactions });
  const chrome = usePlayerChrome({ state, env, playback });
  const input = usePlayerInput({ state, env, playback, shortcuts });

  return { state, env, playback, load, interactions, shortcuts, menu, chrome, input };
}
