import type { ReactNode } from "react";

import { createDispatch } from "@hullperse/hp_utils/match";

import { resolveSplashVariant } from "@/config/settings/screens.config";
import { resolveSplashTexts } from "@/lib/core/fatal/fatal.texts.utils";
import type { FatalVariant } from "@/types/core/fatal";

import { GenericSplash } from "@/components/shared/splash/generic.splash";
import { RetroismSplash } from "@/components/shared/splash/retroism.splash";
import type { SplashVariantProps } from "@/types/core/shared.splash";
import { TerminalSplash } from "@/components/shared/splash/terminal.splash";
import { Win7Splash } from "@/components/shared/splash/win7.splash";
import { Win95Splash } from "@/components/shared/splash/win95.splash";
import { XpSplash } from "@/components/shared/splash/xp.splash";
import { YorhaSplash } from "@/components/shared/splash/yorha.splash";
import type { SplashScreenProps } from "@/types/core/screen.splash";

const renderSplash = createDispatch<[props: SplashVariantProps], ReactNode, FatalVariant>()
  .cases({
    win95: (props) => <Win95Splash {...props} />,
    xp: (props) => <XpSplash {...props} />,
    win7: (props) => <Win7Splash {...props} />,
    generic: (props) => <GenericSplash {...props} />,
    yorha: (props) => <YorhaSplash {...props} />,
    terminal: (props) => <TerminalSplash {...props} />,
    retroism: (props) => <RetroismSplash {...props} />,
  })
  .exhaustive();

export function SplashScreen({
  stages,
  themeName,
  safe = false,
  fastLaunch,
  onToggleFastLaunch,
}: SplashScreenProps) {
  const variant = resolveSplashVariant(themeName, safe);
  const texts = resolveSplashTexts();

  return renderSplash(variant, {
    stages,
    texts,
    fastLaunch,
    onToggleFastLaunch,
  });
}
