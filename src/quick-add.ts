import { environment, launchCommand, LaunchType } from "@raycast/api";
import { getDefaultId } from "./default-playlist";
import {
  addToPlaylist,
  currentSong,
  editablePlaylists,
  listPlaylists,
  perform,
  showBesideName,
  showError,
} from "./sonora";

/** Shows the playlist's name next to the command. */
async function showDefault() {
  const [id, playlists] = await Promise.all([getDefaultId(), listPlaylists()]);
  await showBesideName(playlists.find((each) => each.id === id)?.name);
}

export default async function AddToDefaultPlaylist() {
  if (environment.launchType === LaunchType.Background) {
    // Sonora may be closed, which isn't worth a message here.
    await showDefault().catch(() => showBesideName());
    return;
  }
  try {
    const id = await getDefaultId();
    if (!id) return await pickOne();
    const [song, playlists, editable] = await Promise.all([currentSong(), listPlaylists(), editablePlaylists()]);
    const playlist = playlists.find((each) => each.id === id);
    // Gone, or it belongs to another service than the current one.
    if (!playlist) return await pickOne();
    if (!editable.some((each) => each.id === id)) throw new Error(`You can't add songs to ${playlist.name}`);
    await perform(() => addToPlaylist(playlist, song));
    await showBesideName(playlist.name);
  } catch (error) {
    await showError(error);
  }
}

function pickOne() {
  return launchCommand({ name: "add-to-playlist", type: LaunchType.UserInitiated });
}
