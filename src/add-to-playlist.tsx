import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { getQuickAddId, setQuickAddId } from "./quick-add-playlist";
import { addToPlaylist, currentSong, listPlaylists, perform, Playlist, songName } from "./sonora";
import { useLoad } from "./use-load";

async function load() {
  const [song, playlists, quickAddId] = await Promise.all([currentSong(), listPlaylists(), getQuickAddId()]);
  // Your own playlists first: those followed from someone else usually can't be changed.
  playlists.sort((a, b) => Number(b.owned) - Number(a.owned));
  return { song, playlists, quickAddId };
}

export default function AddToPlaylist() {
  const { data, isLoading } = useLoad(load);
  const [picked, setPicked] = useState<string>();
  const quickAddId = picked ?? data?.quickAddId;

  async function useForQuickAdd(playlist: Playlist) {
    await setQuickAddId(playlist.id);
    setPicked(playlist.id);
    await showToast({ style: Toast.Style.Success, title: `Quick Add now uses ${playlist.name}` });
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder={data ? `Add ${songName(data.song)} to…` : "Search playlists"}>
      <List.EmptyView title={isLoading ? "Loading playlists" : "No playlists found"} icon={Icon.Music} />
      {data?.playlists.map((playlist) => (
        <List.Item
          key={playlist.id}
          icon={Icon.Music}
          title={playlist.name}
          accessories={playlist.id === quickAddId ? [{ tag: "Quick Add" }] : []}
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
              <Action title="Use for Quick Add" icon={Icon.Bolt} onAction={() => useForQuickAdd(playlist)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
