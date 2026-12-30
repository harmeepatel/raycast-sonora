import { environment, launchCommand, LaunchProps, LaunchType } from "@raycast/api";
import { getDefaultId } from "./default-playlist";
import { isKnownPlaylist } from "./playlist-songs";
import {
  addToPlaylist,
  ask,
  currentSong,
  isEditable,
  isLocal,
  listPlaylists,
  Playlist,
  Sent,
  showBesideName,
  showError,
  warnIfRefused,
} from "./sonora";

async function defaultName() {
  const [id, playlists] = await Promise.all([getDefaultId(), listPlaylists()]);
  return playlists.find((each) => each.id === id)?.name;
}

export default async function AddToDefaultPlaylist({
  launchContext,
}: LaunchProps<{ launchContext?: { sent?: Sent } }>) {
  if (environment.launchType === LaunchType.Background) {
    // Add Current Song to Playlist closes before the service answers.
    if (launchContext?.sent) return await warnIfRefused(launchContext.sent);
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
      if (await isLoading(id, playlists)) throw new Error("Sonora is still loading your playlists. Try again shortly");
      // Gone, or it belongs to another service than the current one.
      return await pickOne();
    }
    if (!(await isEditable(playlist))) throw new Error(`You can't add songs to ${playlist.name}`);
    await addToPlaylist(playlist, song);
    await showBesideName(async () => playlist.name);
  } catch (error) {
    await showError(error);
  }
}

/** Whether Sonora just opened and hasn't listed the service's playlists yet, only those on this computer. */
async function isLoading(id: string, playlists: Playlist[]) {
  if (playlists.some((each) => !isLocal(each))) return false;
  const service = await ask<string | null>("provider");
  return service !== null && isKnownPlaylist(service, id);
}

function pickOne() {
  return launchCommand({ name: "add-to-playlist", type: LaunchType.UserInitiated });
}
