import { LocalStorage } from "@raycast/api";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Track } from "./sonora";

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

/** Reads Sonora's saved playlists. Empty when there are none to read. */
async function query(sql: string) {
  try {
    const { stdout } = await promisify(execFile)(
      "/usr/bin/sqlite3",
      ["-readonly", "-cmd", ".timeout 500", CACHE, sql],
      { timeout: 3000, maxBuffer: 16 * 1024 * 1024 },
    );
    return stdout.trim();
  } catch {
    return "";
  }
}

/** The ids of playlists several people can change, which Sonora's command line doesn't mark. */
export async function collaborativePlaylists() {
  const ids = await query(`SELECT json_extract(value, '$.playlist.id') FROM snapshots
    WHERE key LIKE '%/playlist-pages/%' AND json_extract(value, '$.playlist.collaborative')`);
  return new Set(ids.split("\n"));
}

type SavedSong = {
  id: string | null;
  name: string;
  artists: string;
  artist_refs: { name: string }[] | null;
  seconds: number;
};

/** The songs in Sonora's saved copy of the playlist. Empty when there is no copy to read. */
async function savedSongs(provider: string, playlistId: string): Promise<SavedSong[]> {
  const songs = await query(`SELECT json_group_array(json_object(
      'id', json_extract(track.value, '$.id'),
      'name', json_extract(track.value, '$.name'),
      'artists', json_extract(track.value, '$.artists'),
      'artist_refs', json_extract(track.value, '$.artist_refs'),
      'seconds', json_extract(track.value, '$.duration.secs')))
    FROM snapshots, json_each(snapshots.value, '$.tracks') AS track
    WHERE snapshots.key = ${quote(`${provider}/playlist-pages/${playlistId}`)}`);
  return songs ? JSON.parse(songs) : [];
}

/** Also true for the same recording from another album, which has an id of its own. */
function isSameSong(saved: SavedSong, song: Track) {
  if (saved.id === song.id) return true;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const artists = song.artists.join(", ");
  return (
    Boolean(saved.name) &&
    same(saved.name, song.title) &&
    (same(saved.artists ?? "", artists) ||
      same((saved.artist_refs ?? []).map((each) => each.name).join(", "), artists)) &&
    Math.abs(saved.seconds - song.duration) <= 2
  );
}

/** Whether Sonora has saved the playlist for this service before. */
export async function isKnownPlaylist(provider: string, playlistId: string) {
  const key = quote(`${provider}/playlist-pages/${playlistId}`);
  return (await query(`SELECT EXISTS (SELECT 1 FROM snapshots WHERE key = ${key})`)) === "1";
}

/** How many times Sonora's saved copy of the playlist has exactly this song. */
export async function countCopies(provider: string | null, playlistId: string, songId: string) {
  if (provider === null) return 0;
  return (await savedSongs(provider, playlistId)).filter((saved) => saved.id === songId).length;
}

export async function isInPlaylist(provider: string | null, playlistId: string, song: Track & { id: string }) {
  if (name(playlistId, song.id) in (await recentlyAdded())) return true;
  return provider !== null && (await savedSongs(provider, playlistId)).some((saved) => isSameSong(saved, song));
}
