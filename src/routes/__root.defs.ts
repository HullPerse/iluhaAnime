import { createRootRoute, createRoute, redirect } from "@tanstack/react-router";

import { NotFoundScreen } from "@/components/shared/not.found.component";
import OutletComponent from "@/components/shared/outlet.component";
import { RouteErrorScreen } from "@/components/shared/route.error.component";
import { PLAYER_ROUTE } from "@/config/player/player.route.config";
import { settingsSearchSchema } from "@/config/settings/tabs.config";
import { APP_LAYOUT_ROUTE_ID } from "@/config/settings/tab.routes.config";
import { torrentSearchSchema } from "@/config/search/torrent.search.config";
import { firstEnabledTabPath, isEnabledTabPath } from "@/lib/ui/tabs.utils";

export const rootRoute = createRootRoute({
  component: OutletComponent,
  errorComponent: RouteErrorScreen,
  notFoundComponent: NotFoundScreen,
});

export const appLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: APP_LAYOUT_ROUTE_ID,
  beforeLoad: ({ location }) => {
    if (!isEnabledTabPath(location.pathname)) {
      throw redirect({ to: firstEnabledTabPath() });
    }
  },
});

export const searchRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/",
});

export const torrentRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/torrent",
  validateSearch: (search) => torrentSearchSchema.parse(search),
});

export const playerRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/player",
});

export const anilistRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/anilist",
});

export const collectionRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/collection",
});

export const streamRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/stream",
});

export const mangaRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/manga",
});

export const newsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/news",
});

export const settingsRoute = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: "/settings",
  validateSearch: (search) => settingsSearchSchema.parse(search),
});

export const playerWindowRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: PLAYER_ROUTE,
});
