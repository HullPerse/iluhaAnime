import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { attempt } from "@hullperse/hp_utils/attempt";
import { isError, isString } from "@hullperse/hp_utils/is";

import {
  asuraMyCheckSession,
  asuraFinishLogin,
  asuraMyLogout,
  asuraMySessionKey,
  asuraMyWebviewLogin,
} from "@/api/manga.api";
import { useI18n } from "@/hooks/i18n.hook";
import type { TranslationKey } from "@/lib/locale/i18n.utils";

function failureMessage(failure: unknown): string {
  if (isError(failure)) return failure.message;

  if (isString(failure)) return failure;

  return "";
}

function loginErrorKey(message: string): TranslationKey {
  if (message.includes("login_timeout")) return "manga.asura.login.timeout";

  if (message.includes("webview_closed") || message.includes("webview_not_found")) {
    return "manga.asura.login.closed";
  }

  if (message.includes("only available on Windows")) return "manga.asura.login.windows";

  if (message.includes("rejected the session") || message.includes("session_failed")) {
    return "manga.asura.login.session";
  }

  return "manga.asura.login.failed";
}

export function useAsuraMySession() {
  const { t } = useI18n();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const session = useQuery({
    queryKey: asuraMySessionKey,
    queryFn: asuraMyCheckSession,
    retry: false,
    staleTime: 30_000,
  });
  const login = useMutation({
    mutationFn: async () => {
      await asuraMyWebviewLogin();
      await asuraFinishLogin();
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: asuraMySessionKey });
    },
  });
  const logout = useMutation({
    mutationFn: () => asuraMyLogout(),
    onSuccess: () => {
      client.setQueryData(asuraMySessionKey, false);
    },
  });

  const signIn = async (): Promise<boolean> => {
    setError(null);
    const [, failure] = await attempt(login.mutateAsync());

    if (failure) {
      setError(t(loginErrorKey(failureMessage(failure))));

      return false;
    }

    return true;
  };

  const signOut = async (): Promise<boolean> => {
    setError(null);
    const [, failure] = await attempt(logout.mutateAsync());

    if (failure) {
      setError(failureMessage(failure) || t("manga.asura.login.failed"));

      return false;
    }

    return true;
  };

  return {
    signedIn: session.data === true,
    checking: session.isPending,
    pending: login.isPending || logout.isPending,
    error,
    signIn,
    signOut,
  };
}
