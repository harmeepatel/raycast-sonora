import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { getSlots, setSlot, useSlots } from "./quick-playlists";
import { listPlaylists, ownedFirst, perform } from "./sonora";
import { useLoad } from "./use-load";

async function load() {
  const [playlists, slots] = await Promise.all([listPlaylists(), getSlots()]);
  return { playlists: ownedFirst(playlists), slots };
}

export default function SetDefaultPlaylist() {
  const { data, isLoading } = useLoad(load);
  const slots = useSlots(data?.slots);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Choose your default playlist">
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
                title="Set as Default Playlist"
                icon={Icon.Pin}
                onAction={() =>
                  perform(async () => {
                    await setSlot(1, playlist.id);
                    return `${playlist.name} is now your default playlist`;
                  })
                }
              />
              {slots.actions(playlist, [2, 3, 4])}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
