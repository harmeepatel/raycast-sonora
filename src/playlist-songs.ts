import { LocalStorage } from "@raycast/api";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

/** Where Sonora saves the songs of each playlist. Its command line can't list them. */
const CACHE = join(homedir(), "Library/Caches/sonora/cache.sqlite");

const KEY = "recently-added";
/** How long, in milliseconds, to remember a song that was just added. Sonora takes up to 7 seconds to save it. */
const REMEMBER_FOR = 30_000;

/** When songs were added, by playlist and song. */
type Added = Record<string, number>;

const name = (playlistId: string, songId: string) => `${playlistId}/${songId}`;
const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;

async function recentlyAdded(): Promise<Added> {
  const added: Added = JSON.parse((await LocalStorage.getItem<string>(KEY)) ?? "{}");
  return Object.fromEntries(Object.entries(added).filter(([, at]) => Date.now() - at < REMEMBER_FOR));
}

export async function rememberAdded(playlistId: string, songId: string) {
  const added = await recentlyAdded();
  await LocalStorage.setItem(KEY, JSON.stringify({ ...added, [name(playlistId, songId)]: Date.now() }));
}

export async function forgetAdded(playlistId: string, songId: string) {
  const added = await recentlyAdded();
  delete added[name(playlistId, songId)];
  await LocalStorage.setItem(KEY, JSON.stringify(added));
}

/** Whether Sonora's saved copy of the playlist has the song. False when there is no copy to read. */
async function isSaved(provider: string, playlistId: string, songId: string) {
  const sql = `SELECT EXISTS (
    SELECT 1 FROM snapshots, json_each(snapshots.value, '$.tracks') AS track
    WHERE snapshots.key = ${quote(`${provider}/playlist-pages/${playlistId}`)}
      AND json_extract(track.value, '$.id') = ${quote(songId)})`;
  try {
    const { stdout } = await promisify(execFile)(
      "/usr/bin/sqlite3",
      ["-readonly", "-cmd", ".timeout 500", CACHE, sql],
      { timeout: 3000 },
    );
    return stdout.trim() === "1";
  } catch {
    return false;
  }
}

export async function isInPlaylist(provider: string | null, playlistId: string, songId: string) {
  if (name(playlistId, songId) in (await recentlyAdded())) return true;
  return provider !== null && isSaved(provider, playlistId, songId);
}
