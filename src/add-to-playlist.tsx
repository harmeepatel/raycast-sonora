import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { getDefaultId, setDefaultId } from "./default-playlist";
import { addToPlaylist, currentSong, listPlaylists, perform, Playlist, songName } from "./sonora";
import { useLoad } from "./use-load";

async function load() {
  const [song, playlists, defaultId] = await Promise.all([currentSong(), listPlaylists(), getDefaultId()]);
  // Your own playlists first: those followed from someone else usually can't be changed.
  playlists.sort((a, b) => Number(b.owned) - Number(a.owned));
  return { song, playlists, defaultId };
}

export default function AddToPlaylist() {
  const { data, isLoading } = useLoad(load);
  const [picked, setPicked] = useState<string>();
  const defaultId = picked ?? data?.defaultId;

  async function setAsDefault(playlist: Playlist) {
    await setDefaultId(playlist.id);
    setPicked(playlist.id);
    await showToast({ style: Toast.Style.Success, title: `${playlist.name} is now your default playlist` });
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder={data ? `Add ${songName(data.song)} to…` : "Search playlists"}>
      <List.EmptyView title={isLoading ? "Loading playlists" : "No playlists found"} icon={Icon.Music} />
      {data?.playlists.map((playlist) => (
        <List.Item
          key={playlist.id}
          icon={Icon.Music}
          title={playlist.name}
          accessories={playlist.id === defaultId ? [{ tag: "Default" }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Add Song"
                icon={Icon.Plus}
                onAction={() =>
                  perform(async () => {
                    await addToPlaylist(playlist, data.song);
                    return `Sent ${songName(data.song)} to ${playlist.name}`;
                  })
                }
              />
              <Action title="Set as Default Playlist" icon={Icon.Pin} onAction={() => setAsDefault(playlist)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
