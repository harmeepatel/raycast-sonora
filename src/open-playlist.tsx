import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { ask, listPlaylists, openInSonora, perform, performPlayback, Playlist, send } from "./sonora";
import { useLoad } from "./use-load";

async function load() {
  const [playlists, provider] = await Promise.all([listPlaylists(), ask<string | null>("provider")]);
  return { playlists, provider };
}

/** Sonora plays and opens playlists by link, not id. Only Apple Music's links are built so far. */
function linkTo(playlist: Playlist, provider: string | null) {
  if (provider !== "apple") throw new Error("Opening playlists only works with Apple Music for now");
  return `https://music.apple.com/library/playlist/${encodeURIComponent(playlist.id)}`;
}

export default function OpenPlaylist() {
  const { data, isLoading } = useLoad(load);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search playlists">
      <List.EmptyView
        title={isLoading ? "Loading playlists" : "No playlists found"}
        description={isLoading ? undefined : "If Sonora just opened, try again shortly"}
        icon={Icon.Music}
      />
      {data?.playlists.map((playlist) => (
        <List.Item
          key={playlist.id}
          icon={Icon.Music}
          title={playlist.name}
          actions={
            <ActionPanel>
              <Action
                title="Play"
                icon={Icon.Play}
                onAction={() =>
                  performPlayback(async () => {
                    await send("play", linkTo(playlist, data.provider));
                    return `Playing ${playlist.name}`;
                  })
                }
              />
              <Action
                title="Open in Sonora"
                icon={Icon.AppWindow}
                onAction={() =>
                  perform(async () => {
                    await openInSonora(linkTo(playlist, data.provider));
                    return `Opened ${playlist.name}`;
                  })
                }
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
