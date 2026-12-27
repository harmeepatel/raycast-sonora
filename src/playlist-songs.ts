import { homedir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Track } from "./sonora";

/** Where Sonora saves the songs of each playlist. Its command line can't list them. */
const CACHE = join(homedir(), "Library/Caches/sonora/cache.sqlite");

const keyOf = (provider: string, playlistId: string) => `${provider}/playlist-pages/${playlistId}`;

/** Reads Sonora's saved playlists. Nothing when there are none to read. */
async function query<T>(read: (saved: DatabaseSync) => T) {
  try {
    // Loaded here, so that without it everything else still works.
    const { DatabaseSync } = await import("node:sqlite");
    const saved = new DatabaseSync(CACHE, { readOnly: true, timeout: 500 });
    try {
      return read(saved);
    } finally {
      saved.close();
    }
  } catch {
    return undefined;
  }
}

/** Which of these playlists several people can change. Sonora's command line doesn't mark them. */
export async function collaborativePlaylists(provider: string, playlistIds: string[]) {
  const found = await query((saved) => {
    // The playlist comes before its songs, so reading the start of each is enough, and much faster.
    const start = saved.prepare("SELECT substr(value, 1, 8000) AS text FROM snapshots WHERE key = ?");
    return playlistIds.filter((id) => {
      const text = start.get(keyOf(provider, id))?.text;
      return typeof text === "string" && /"collaborative":(true|false)/.exec(text)?.[1] === "true";
    });
  });
  return new Set(found);
}

type SavedSong = {
  id: string | null;
  name: string;
  artists: string;
  artist_refs: { name: string }[] | null;
  duration: { secs: number };
};

/** The songs in Sonora's saved copy of the playlist. Empty when it can't be read, and nothing when there is none. */
async function savedSongs(provider: string, playlistId: string) {
  const copy = await query((saved) => {
    const row = saved.prepare("SELECT value FROM snapshots WHERE key = ?").get(keyOf(provider, playlistId));
    return { songs: row && ((JSON.parse(String(row.value)) as { tracks?: SavedSong[] }).tracks ?? []) };
  });
  return copy ? copy.songs : [];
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
    Math.abs(saved.duration?.secs - song.duration) <= 2
  );
}

/** Whether Sonora has saved the playlist for this service. */
export async function isKnownPlaylist(provider: string, playlistId: string) {
  return Boolean(
    await query((saved) => saved.prepare("SELECT 1 FROM snapshots WHERE key = ?").get(keyOf(provider, playlistId))),
  );
}

/** How many times Sonora's saved copy of the playlist has exactly this song. */
export async function countCopies(provider: string | null, playlistId: string, songId: string) {
  if (provider === null) return 0;
  return ((await savedSongs(provider, playlistId)) ?? []).filter((saved) => saved.id === songId).length;
}

/** Looks for the song in Sonora's saved copy of the playlist. A new playlist isn't saved yet. */
export async function findInPlaylist(
  provider: string | null,
  playlistId: string,
  song: Track & { id: string },
): Promise<"found" | "missing" | "unsaved"> {
  const songs = provider === null ? [] : await savedSongs(provider, playlistId);
  if (!songs) return "unsaved";
  return songs.some((saved) => isSameSong(saved, song)) ? "found" : "missing";
}
