import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { getDefaultId, setDefaultId } from "./default-playlist";
import { addToPlaylist, canHold, currentSong, editablePlaylists, perform, Playlist, songName } from "./sonora";
import { useLoad } from "./use-load";

async function load() {
  const [song, playlists, defaultId] = await Promise.all([currentSong(), editablePlaylists(), getDefaultId()]);
  return { song, playlists: playlists.filter((playlist) => canHold(playlist, song)), defaultId };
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
      <List.EmptyView
        title={isLoading ? "Loading playlists" : "No playlists you can add to"}
        description={isLoading ? undefined : "If Sonora just opened, try again shortly"}
        icon={Icon.Music}
      />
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
                onAction={() => perform(() => addToPlaylist(playlist, data.song))}
              />
              <Action title="Set as Default Playlist" icon={Icon.Pin} onAction={() => setAsDefault(playlist)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
