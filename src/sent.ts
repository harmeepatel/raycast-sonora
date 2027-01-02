import { LocalStorage } from "@raycast/api";
import type { Track } from "./sonora";

/**
 * The songs that were sent to a playlist and haven't been seen in it yet. The service may have added one without
 * confirming it, or take a while to list it. However long that is, adding it again needs a second run. Each has a key of
 * its own, so runs at the same time never overwrite each other's.
 */
const keyOf = (playlistId: string, songId: string | null) => `sent ${playlistId} ${songId}`;

export const rememberSent = (playlistId: string, song: Track) =>
  LocalStorage.setItem(keyOf(playlistId, song.id), JSON.stringify(song));

/** The keys of the ones that `isIt` is true for. */
export async function findSent(playlistId: string, isIt: (song: Track) => boolean) {
  const items = Object.entries(await LocalStorage.allItems<Record<string, string>>());
  return items
    .filter(([key, song]) => key.startsWith(keyOf(playlistId, "")) && isIt(JSON.parse(song) as Track))
    .map(([key]) => key);
}

export const forgetSent = (keys: string[]) => Promise.all(keys.map((key) => LocalStorage.removeItem(key)));
