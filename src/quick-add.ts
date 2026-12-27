import { launchCommand, LaunchType } from "@raycast/api";
import { getFavoriteId } from "./favorite-playlist";
import { addToPlaylist, currentSong, listPlaylists, perform, showError, songName } from "./sonora";

export default async function AddToFavoritePlaylist() {
  const id = await getFavoriteId();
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
  } catch (error) {
    await showError(error);
  }
}

function pickOne() {
  return launchCommand({ name: "add-to-playlist", type: LaunchType.UserInitiated });
}
