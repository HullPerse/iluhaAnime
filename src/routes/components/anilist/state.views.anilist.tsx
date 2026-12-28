import type { ComponentType } from "react";

import type { AniListViewState } from "@/types/anilist/anilist";

import { FriendErrorView } from "./state/friend.error.view.state";
import { LoadingView } from "./state/loading.view.state";
import { LoginView } from "./state/login.view.state";

const STATE_VIEWS: Record<string, ComponentType<{ onLogin: () => void }>> = {
  loading: LoadingView,
  globalLoading: LoadingView,
  friendLoading: LoadingView,
  friendError: FriendErrorView,
  login: LoginView,
};

function AniListStateViews({
  view,
  onLogin,
}: {
  view: AniListViewState | null;
  onLogin: () => void;
}) {
  const StateView = view === null ? undefined : STATE_VIEWS[view];

  return StateView ? <StateView onLogin={onLogin} /> : null;
}

export default AniListStateViews;
