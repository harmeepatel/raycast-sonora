import { homedir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Track } from "./sonora";

/** Where Sonora saves the songs of each playlist. Its command line can't list them. */
const CACHE = join(homedir(), "Library/Caches/sonora/cache.sqlite");

const keyOf = (provider: string, playlistId: string) => `${provider}/playlist-pages/${playlistId}`;

/** Reads Sonora's saved playlists. Nothing when there are none to read. */
function query<T>(read: (saved: DatabaseSync) => T) {
  try {
    // Much faster than an import, and without it everything else still works.
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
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
export function collaborativePlaylists(provider: string, playlistIds: string[]) {
  const found = query((saved) => {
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

/** Sonora's saved copy of the playlist, as bytes. Empty when it can't be read, and nothing when there is none. */
function savedCopy(provider: string, playlistId: string) {
  const copy = query((saved) => {
    const find = saved.prepare("SELECT CAST(value AS BLOB) AS bytes FROM snapshots WHERE key = ?");
    const bytes = find.get(keyOf(provider, playlistId))?.bytes as Uint8Array | undefined;
    return { bytes: bytes && Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length) };
  });
  return copy ? copy.bytes : Buffer.alloc(0);
}

function songsIn(copy: Buffer) {
  try {
    return (JSON.parse(copy.toString()) as { tracks?: SavedSong[] }).tracks ?? [];
  } catch {
    return [];
  }
}

/** Matches exactly this text in a pattern. */
const literal = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

/** Whether the copy has the song. It can hold thousands, so its text is searched before building all of them. */
function hasSong(copy: Buffer, song: Track & { id: string }) {
  const id = JSON.stringify(song.id);
  const title = JSON.stringify(song.title);
  // One byte per character is the quickest to make and search. It garbles accents, but the same way on both sides.
  const text = copy.toString("latin1");
  if (text.includes(Buffer.from(`{"id":${id},"name":${title}`).toString("latin1"))) return true;

  // Upper and lower case of accented letters only match in the real text.
  const isPlain = /^[ -~]*$/.test(title);
  const either = new RegExp(`${literal(id)}|${literal(title)}`, "iu");
  return either.test(isPlain ? text : copy.toString()) && songsIn(copy).some((saved) => isSameSong(saved, song));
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
export function isKnownPlaylist(provider: string, playlistId: string) {
  const find = "SELECT 1 FROM snapshots WHERE key = ?";
  return query((saved) => saved.prepare(find).get(keyOf(provider, playlistId))) !== undefined;
}

/** How many times Sonora's saved copy of the playlist has exactly this song. */
export function countCopies(provider: string | null, playlistId: string, songId: string) {
  const copy = provider === null ? undefined : savedCopy(provider, playlistId);
  if (!copy) return 0;
  // With its id in there at most once, there's no need to build all the songs.
  const id = JSON.stringify(songId);
  const first = copy.indexOf(id);
  if (first < 0) return 0;
  if (copy.indexOf(id, first + 1) < 0) return 1;
  return songsIn(copy).filter((saved) => saved.id === songId).length;
}

/** Looks for the song in Sonora's saved copy of the playlist. A new playlist isn't saved yet. */
export function findInPlaylist(provider: string | null, playlistId: string, song: Track & { id: string }) {
  if (provider === null) return "missing";
  const copy = savedCopy(provider, playlistId);
  if (!copy) return "unsaved";
  return hasSong(copy, song) ? "found" : "missing";
}
