import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Copy, Link } from "lucide-react";
import { useState } from "react";

import { torrentApi } from "@/api/torrent.api";
import { FlagIcon } from "@/components/shared/flag.component";
import { SmallLoader } from "@/components/shared/loader/small.loader";
import Modal from "@/components/shared/modal.component";
import Tabs from "@/components/shared/tabs.component";
import { Button } from "@/components/ui/button.component";
import { useAppQuery } from "@/hooks/app.query.hook";
import { useI18n } from "@/hooks/i18n.hook";
import { queryKeys } from "@/lib/core/hotkeys/keys.utils";
import { attempt } from "@hullperse/hp_utils/attempt";
import { formatBytes } from "@hullperse/hp_utils/bytes";
import { buildTorrentLink } from "@/lib/core/system/deeplink.utils";
import { showError, formatErrorDetail } from "@/lib/core/ui/notification.utils";
import type { TorrentHash } from "@/types/core/types";

import { TorrentTrackersBlock } from "@/routes/components/torrent/sections/trackers.sections";

import { splitAddr } from "@/lib/torrent/peers.utils";

export function TorrentPeersModal({
  id,
  infoHash,
  open,
  onClose,
}: {
  id: number;
  infoHash: string;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"peers" | "trackers">("peers");
  const query = useAppQuery("live", {
    queryKey: queryKeys.torrentDiagnostics(id, infoHash),
    queryFn: () => torrentApi.getTorrentDiagnostics(id, infoHash),
    enabled: open,
    refetchInterval: 10000,
    refetchIntervalInBackground: false,
  });

  if (!open) return null;
  const copyText = (label: string, value: string) => {
    (async () => {
      const [, error] = await attempt(writeText(value));

      if (error) showError(label, formatErrorDetail(error));
    })();
  };

  const peers = query.data?.peers ?? [];
  const trackers = query.data?.trackers ?? [];
  const copies = [
    {
      icon: Copy,
      label: t("torrent.copy.magnet"),
      value: `magnet:?xt=urn:btih:${infoHash}`,
    },
    { icon: Copy, label: t("torrent.copy.infohash"), value: infoHash },
    { icon: Link, label: t("torrent.copy.link"), value: buildTorrentLink(infoHash as TorrentHash) },
  ];

  return (
    <Modal header={t("torrent.peers.title")} onClose={onClose} className="w-2xl">
      <div className="flex min-w-0 flex-col gap-1">
        <renderParts.part1
          copies={copies}
          copyText={copyText}
          t={t}
          peers={peers}
          trackers={trackers}
          tab={tab}
          setTab={setTab}
          query={query}
        />
        <renderParts.part2
          query={query}
          tab={tab}
          t={t}
          peers={peers}
          id={id}
          infoHash={infoHash}
          trackers={trackers}
        />
      </div>
    </Modal>
  );
}

const renderParts = { part1: renderPart1, part2: renderPart2 };

function renderPart1({
  copies,
  copyText,
  t,
  peers,
  trackers,
  tab,
  setTab,
  query,
}: {
  copies: {
    icon: import("../../../../node_modules/lucide-react/dist/lucide-react").LucideIcon;
    label: string;
    value: string;
  }[];
  copyText: (label: string, value: string) => void;
  t: ReturnType<typeof useI18n>["t"];
  peers: import("@/types/torrent/torrent").TorrentDiagPeer[];
  trackers: string[];
  tab: "peers" | "trackers";
  setTab: React.Dispatch<React.SetStateAction<"peers" | "trackers">>;
  query: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    import("@/types/torrent/torrent").TorrentDiagnostics,
    Error
  >;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-1">
        {copies.map((copy) => (
          <Button
            key={copy.label}
            variant="secondary"
            title={copy.label}
            onClick={() => copyText(copy.label, copy.value)}
          >
            <copy.icon />
            {copy.label}
          </Button>
        ))}
      </div>
      <div className="shrink-0">
        <Tabs
          tabs={[
            { id: "peers", label: `${t("torrent.peers.title")} (${peers.length})` },
            {
              id: "trackers",
              label: `${t("torrent.diagnostics.trackers")} (${trackers.length})`,
            },
          ]}
          activeTab={tab}
          onChange={setTab}
        />
      </div>
      {query.isLoading && (
        <div className="flex items-center gap-1 px-0.5 py-0.5">
          <SmallLoader size={3} />
        </div>
      )}
      {query.isError && (
        <div className="text-hint windows95-text px-0.5 py-0.5 text-xs">
          {t("torrent.diagnostics.error")}
        </div>
      )}
    </>
  );
}

function renderPart2({
  query,
  tab,
  t,
  peers,
  id,
  infoHash,
  trackers,
}: {
  query: import("../../../../node_modules/@tanstack/react-query/build/modern/types").UseQueryResult<
    import("@/types/torrent/torrent").TorrentDiagnostics,
    Error
  >;
  tab: "peers" | "trackers";
  t: ReturnType<typeof useI18n>["t"];
  peers: import("@/types/torrent/torrent").TorrentDiagPeer[];
  id: number;
  infoHash: string;
  trackers: string[];
}) {
  return (
    <>
      {query.data && tab === "peers" && (
        <table
          aria-label={t("torrent.peers.title")}
          className="windows95-text w-full min-w-0 table-fixed border-separate border-spacing-x-1 text-xs"
        >
          <thead>
            <tr className="bg-primary sticky top-0 z-(--z-panel) font-bold">
              <th
                scope="col"
                aria-label={t("torrent.peers.country")}
                className="w-4 px-0 text-left"
                title={t("torrent.peers.country")}
              />
              <th scope="col" className="px-0 text-left">
                {t("torrent.peers.address")}
              </th>
              <th scope="col" className="w-24 px-0 text-left">
                {t("torrent.peers.client")}
              </th>
              <th scope="col" className="w-10 px-0 text-left">
                {t("torrent.peers.connection")}
              </th>
              <th scope="col" className="w-16 px-0 text-right">
                {t("torrent.peers.downloaded")}
              </th>
              <th scope="col" className="w-16 px-0 text-right">
                {t("torrent.peers.uploaded")}
              </th>
            </tr>
          </thead>
          <tbody>
            {peers.length === 0 && (
              <tr>
                <td colSpan={6} className="text-hint py-0.5">
                  {t("torrent.diagnostics.empty")}
                </td>
              </tr>
            )}
            {peers.map((peer) => {
              const { host, port } = splitAddr(peer.addr);

              return (
                <tr
                  key={peer.addr}
                  className="hover:bg-surface"
                  title={`${peer.addr} - ${peer.state}${peer.errors > 0 ? ` (E${peer.errors})` : ""}`}
                >
                  <td className="w-4 py-0.5 align-middle">
                    <FlagIcon code={peer.country} />
                  </td>
                  <td className="py-0.5 align-middle">
                    <div className="flex min-w-0 items-center gap-1">
                      <span className="min-w-0 truncate">{port ? `${host}:${port}` : host}</span>
                      {peer.errors > 0 && (
                        <span
                          className="text-destructive shrink-0"
                          title={`${t("torrent.peers.errors")}: ${peer.errors}`}
                        >
                          E{peer.errors}
                        </span>
                      )}
                      <span className="text-hint shrink-0 truncate">{peer.state}</span>
                    </div>
                  </td>
                  <td className="text-hint w-24 truncate px-0 py-0.5 align-middle">
                    {peer.client_name ?? "-"}
                  </td>
                  <td className="text-hint w-10 truncate px-0 py-0.5 align-middle">
                    {peer.conn_kind ?? "-"}
                  </td>
                  <td className="w-16 px-0 py-0.5 text-right align-middle tabular-nums">
                    {formatBytes(peer.down_bytes)}
                  </td>
                  <td className="w-16 px-0 py-0.5 text-right align-middle tabular-nums">
                    {formatBytes(peer.up_bytes)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {query.data && tab === "trackers" && (
        <TorrentTrackersBlock id={id} infoHash={infoHash} trackers={trackers} />
      )}
    </>
  );
}
