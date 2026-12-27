import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { getDefaultId, setDefaultId } from "./default-playlist";
import { listPlaylists, ownedFirst, perform } from "./sonora";
import { useLoad } from "./use-load";

async function load() {
  const [playlists, defaultId] = await Promise.all([listPlaylists(), getDefaultId()]);
  return { playlists: ownedFirst(playlists), defaultId };
}

export default function SetDefaultPlaylist() {
  const { data, isLoading } = useLoad(load);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Choose your default playlist">
      <List.EmptyView title={isLoading ? "Loading playlists" : "No playlists found"} icon={Icon.Music} />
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
                  perform(async () => {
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
