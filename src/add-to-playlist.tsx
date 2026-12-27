import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { getSlots, useSlots } from "./quick-playlists";
import { addToPlaylist, currentSong, listPlaylists, ownedFirst, perform, songName } from "./sonora";
import { useLoad } from "./use-load";

async function load() {
  const [song, playlists, slots] = await Promise.all([currentSong(), listPlaylists(), getSlots()]);
  return { song, playlists: ownedFirst(playlists), slots };
}

export default function AddToPlaylist() {
  const { data, isLoading } = useLoad(load);
  const slots = useSlots(data?.slots);

  return (
    <List isLoading={isLoading} searchBarPlaceholder={data ? `Add ${songName(data.song)} to…` : "Search playlists"}>
      <List.EmptyView title={isLoading ? "Loading playlists" : "No playlists found"} icon={Icon.Music} />
      {data?.playlists.map((playlist) => (
        <List.Item
          key={playlist.id}
          icon={Icon.Music}
          title={playlist.name}
          accessories={slots.tags(playlist)}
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
              {slots.actions(playlist)}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
