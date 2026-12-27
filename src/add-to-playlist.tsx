import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { getFavoriteId, setFavoriteId } from "./favorite-playlist";
import { addToPlaylist, currentSong, listPlaylists, perform, Playlist, songName } from "./sonora";
import { useLoad } from "./use-load";

async function load() {
  const [song, playlists, favoriteId] = await Promise.all([currentSong(), listPlaylists(), getFavoriteId()]);
  // Your own playlists first: those followed from someone else usually can't be changed.
  playlists.sort((a, b) => Number(b.owned) - Number(a.owned));
  return { song, playlists, favoriteId };
}

export default function AddToPlaylist() {
  const { data, isLoading } = useLoad(load);
  const [picked, setPicked] = useState<string>();
  const favoriteId = picked ?? data?.favoriteId;

  async function setAsFavorite(playlist: Playlist) {
    await setFavoriteId(playlist.id);
    setPicked(playlist.id);
    await showToast({ style: Toast.Style.Success, title: `${playlist.name} is now your favorite playlist` });
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder={data ? `Add ${songName(data.song)} to…` : "Search playlists"}>
      <List.EmptyView title={isLoading ? "Loading playlists" : "No playlists found"} icon={Icon.Music} />
      {data?.playlists.map((playlist) => (
        <List.Item
          key={playlist.id}
          icon={Icon.Music}
          title={playlist.name}
          accessories={playlist.id === favoriteId ? [{ tag: "Favorite" }] : []}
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
              <Action title="Set as Favorite Playlist" icon={Icon.Star} onAction={() => setAsFavorite(playlist)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
