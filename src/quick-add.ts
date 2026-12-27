import { environment, launchCommand, LaunchType, updateCommandMetadata } from "@raycast/api";
import { getDefaultId } from "./default-playlist";
import { addToPlaylist, currentSong, listPlaylists, perform, showError, songName } from "./sonora";

export default async function AddToDefaultPlaylist() {
  const id = await getDefaultId();
  if (environment.launchType === LaunchType.Background) {
    // Only shows the playlist's name next to the command.
    const playlists = id ? await listPlaylists().catch(() => []) : [];
    await updateCommandMetadata({ subtitle: playlists.find((each) => each.id === id)?.name ?? null });
    return;
  }
  if (!id) return pickOne();
  try {
    const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
    const playlist = playlists.find((each) => each.id === id);
    // Gone, or it belongs to another provider than the current one.
    if (!playlist) return pickOne();
    await perform(async () => {
      await addToPlaylist(playlist, song);
      return `Sent ${songName(song)} to ${playlist.name}`;
    });
    await updateCommandMetadata({ subtitle: playlist.name });
  } catch (error) {
    await showError(error);
  }
}

function pickOne() {
  return launchCommand({ name: "add-to-playlist", type: LaunchType.UserInitiated });
}
