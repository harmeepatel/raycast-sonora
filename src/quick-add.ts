import { environment, launchCommand, LaunchType } from "@raycast/api";
import { getDefaultId } from "./default-playlist";
import { addToPlaylist, ask, currentSong, isLocal, listPlaylists, showBesideName, showError } from "./sonora";

async function defaultName() {
  const [id, playlists] = await Promise.all([getDefaultId(), listPlaylists()]);
  return playlists.find((each) => each.id === id)?.name;
}

export default async function AddToDefaultPlaylist() {
  if (environment.launchType === LaunchType.Background) {
    await showBesideName(defaultName);
    return;
  }
  try {
    // Asked for at the same time, though they only matter with a default.
    const asked = Promise.all([currentSong(), listPlaylists()]);
    asked.catch(() => {});
    const id = await getDefaultId();
    if (!id) return await pickOne();
    const [song, playlists] = await asked;
    const playlist = playlists.find((each) => each.id === id);
    if (!playlist) {
      // Without the service's playlists, only those on this computer are listed.
      if (playlists.every(isLocal) && (await ask<string | null>("provider"))) {
        throw new Error("Sonora hasn't loaded your playlists. Try again shortly, or set another default playlist");
      }
      // Gone, or it belongs to another service than the current one.
      return await pickOne();
    }
    if (!playlist.editable) throw new Error(`You can't add songs to ${playlist.name}`);
    await addToPlaylist(playlist, song);
    await showBesideName(async () => playlist.name);
  } catch (error) {
    await showError(error);
  }
}

function pickOne() {
  return launchCommand({ name: "add-to-playlist", type: LaunchType.UserInitiated });
}
