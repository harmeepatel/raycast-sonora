import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { getDefaultId, setDefaultId } from "./default-playlist";
import { LoadFailed } from "./load-failed";
import { listPlaylists, performFromList, Playlist } from "./sonora";
import { useLoad } from "./use-load";

type Data = { playlists: Playlist[]; defaultId?: string };

async function load(): Promise<Data> {
  const [playlists, defaultId] = await Promise.all([listPlaylists(), getDefaultId()]);
  return { playlists: playlists.filter(({ editable }) => editable), defaultId };
}

export default function SetDefaultPlaylist() {
  const { data, error, isLoading, reload } = useLoad(load);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Choose your default playlist">
      {error ? (
        <LoadFailed error={error} onRetry={reload} />
      ) : (
        <List.EmptyView
          title={isLoading ? "Loading playlists" : "No playlists you can add to"}
          description={isLoading ? undefined : "If Sonora just opened, try again shortly"}
          icon={Icon.Music}
        />
      )}
      {data?.playlists.map((playlist) => (
        <List.Item
          key={playlist.id}
          icon={Icon.Music}
          title={playlist.name}
          accessories={playlist.id === data.defaultId ? [{ tag: "Default" }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Set as Default Playlist"
                icon={Icon.Pin}
                onAction={() =>
                  performFromList(async () => {
                    await setDefaultId(playlist.id);
                    return `${playlist.name} is now your default playlist`;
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
