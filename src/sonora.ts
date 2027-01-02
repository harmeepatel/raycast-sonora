import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  environment,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  open,
  openExtensionPreferences,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
  updateCommandMetadata,
} from "@raycast/api";
import { askDirectly, change, sendDirectly, understand } from "./direct";
import { appAt, commandLineOf } from "./platform";
import { claim, isConfirmed, oneAtATime, release } from "./recent";
import { findSent, forgetSent, rememberSent } from "./sent";

export type Track = {
  id: string | null;
  title: string;
  artists: string[];
  album: string;
  /** The address of the album art. */
  cover: string | null;
  /** In seconds. */
  duration: number;
  /** Its page at the service, if it has one. */
  link: string | null;
};

export type Current = {
  state: "playing" | "paused" | "loading" | "idle";
  track: Track;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  volume: number;
  liked: boolean | null;
  provider: string | null;
  /** Where the song was played from. */
  origin: { kind: string; id: string; name: string | null } | null;
};

export type Playlist = {
  id: string;
  name: string;
  public: boolean;
  owned: boolean;
  /** Whether you can change its songs. */
  editable: boolean;
};

export type Service = {
  slug: string;
  /** Whether Sonora has an account for it. */
  stored: boolean;
  current: boolean;
};

export type QueueEntry = {
  track: Track;
  /** Part of what's playing, added by hand, or suggested by Sonora once the rest has played. */
  kind: "context" | "queued" | "suggested";
  /** What edits name the entry by. Missing while another device is playing. */
  uid: string | null;
};

/** The most songs Sonora lists before, and after, the current one. */
export const QUEUE_LIMIT = 100;

export type Queue = {
  /** In play order, so the last one played is at the end. */
  previous: QueueEntry[];
  current: QueueEntry | null;
  /** In play order, at most 100. */
  upcoming: QueueEntry[];
};

export type Hit = {
  kind: "song" | "album" | "artist" | "playlist";
  id: string;
  title: string;
  /** The artists, or a playlist's owner. Empty for an artist. */
  by: string;
  /** In seconds, for a song. */
  duration: number | null;
  link: string;
};

/** Exit code of the `sonora` command when the app isn't open. */
const NOT_RUNNING = 3;

class SonoraError extends Error {
  constructor(
    message: string,
    /** "unknown" when Sonora may have done it anyway. */
    readonly kind: "not-running" | "not-found" | "refused" | "unknown",
  ) {
    super(message);
  }
}

/** Whether a change that failed may have been made anyway, since Sonora didn't answer. */
export const isUnanswered = (error: unknown) => !(error instanceof SonoraError) || error.kind === "unknown";

function appPath() {
  return appAt(getPreferenceValues<Preferences>().sonoraApp);
}

/** Runs Sonora's own command line, which talks to the running app over a local socket. */
function run(args: string[], options: { signal?: AbortSignal; timeout?: number } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(commandLineOf(appPath()), args, { timeout: 15_000, ...options }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      if (error.code === "ENOENT") return reject(new SonoraError("Sonora isn't installed there", "not-found"));
      if (error.code === NOT_RUNNING) return reject(new SonoraError("Sonora isn't running", "not-running"));
      const reason = error.killed ? "Sonora took too long to answer" : stderr.trim().replace(/^sonora: /, "");
      const message = reason || "Sonora refused the command";
      // The service may also have made a change to a playlist that it didn't confirm.
      const isUnanswered = error.killed || /did not answer|could not change the playlist/.test(message);
      reject(new SonoraError(message[0].toUpperCase() + message.slice(1), isUnanswered ? "unknown" : "refused"));
    });
  });
}

/** For commands that only answer with success or failure. */
export async function send(...args: string[]): Promise<void> {
  if (!(await sendDirectly(change(args)))) await run(args);
}

/** For commands that answer with a value. */
export async function ask<T>(...args: string[]): Promise<T> {
  const answer = await askDirectly(args);
  return answer ? (answer.value as T) : understand<T>(await run(["--json", ...args]));
}

export async function currentSong(): Promise<Current> {
  const current = await ask<Current | null>("current");
  if (!current) throw new SonoraError("Nothing is playing", "refused");
  return current;
}

/** Answers once the service has signed in, which can take a while. */
export async function switchService(slug: string) {
  await run(["provider", "--", slug], { timeout: 60_000 });
}

export async function search(text: string, signal: AbortSignal): Promise<Hit[]> {
  // "--" keeps a search like "-1" from being read as an option.
  return understand<Hit[]>(await run(["--json", "search", "-n", "100", "--", text], { signal }));
}

/** For what Sonora tells only since 1.0.0. */
function needNewer(value: unknown) {
  if (value === undefined) throw new SonoraError("Update Sonora to version 1.0.0 or newer", "refused");
}

/** The song's page at the service, or null without one. */
export function linkOf({ track }: Current) {
  needNewer(track.link);
  return track.link;
}

export async function listPlaylists() {
  const playlists = await ask<Playlist[]>("playlist", "list");
  if (playlists.length) needNewer(playlists[0].editable);
  return playlists;
}

/** Every song of a playlist, in order, with the changes that were just made. */
export function songsIn(playlist: Playlist) {
  return ask<Track[]>("playlist", "tracks", playlist.id);
}

/** 192 as "3:12", 3723 as "1:02:03". */
export function clock(seconds: number) {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  if (!parts[0]) parts.shift();
  return parts.map((part, index) => (index ? String(part).padStart(2, "0") : part)).join(":");
}

/** Opens a song, album, artist or playlist page in the app. */
export function openInSonora(link: string) {
  return open(`sonora://open?url=${encodeURIComponent(link)}`);
}

export function songName({ track }: { track: Track }) {
  return track.artists.length ? `${track.title} – ${track.artists.join(", ")}` : track.title;
}

/** The id to put in a playlist. Radio stations have one too, but it isn't a song. */
export function playlistSongId({ track: { id } }: Current) {
  if (!id || id.startsWith("station:")) throw new SonoraError("This song can't be added to a playlist", "refused");
  return id;
}

/** Whether a song is a file from the music folder instead of the service's. */
export const isFile = (songId: string) => songId.startsWith("local:");

/** Whether a playlist is kept on this computer instead of by the service. */
export const isLocal = (playlist: Playlist) => playlist.id.startsWith("local-playlist:");

/**
 * Whether the playlist can hold the song: files only go with files, and the service's songs with its own. Sonora
 * reports success for the rest too.
 */
export function canHold(playlist: Playlist, song: Current) {
  return isLocal(playlist) === isFile(playlistSongId(song));
}

/** Creates a playlist with one song in it, kept with the song: on this computer for your own files. */
export async function createPlaylist(name: string, songId: string) {
  const local = isFile(songId);
  if (await sendDirectly({ playlists: { create: { name, tracks: [songId], local } } })) return;
  // "--" keeps a name that starts with a dash from being read as an option.
  await run(["playlist", "create", ...(local ? ["--local"] : []), `--tracks=${songId}`, "--", name]);
}

/** What adding a song is remembered as. */
const addTo = (playlist: Playlist, songId: string) => `add ${playlist.id} ${songId}`;

/** What removing a song is remembered as. */
export const removeOf = (playlist: Playlist, songId: string) => `remove ${playlist.id} ${songId}`;

/** Also true for the same recording from another album, which has an id of its own. */
function isSameSong(one: Track, other: Track) {
  if (one.id === other.id) return true;
  const textOf = ({ title, artists }: Track) => `${title}\n${artists.join(", ")}`.toLowerCase();
  return Boolean(one.title) && textOf(one) === textOf(other) && Math.abs(one.duration - other.duration) <= 2;
}

/**
 * The playlist's songs, and what was sent there without being seen since. That's read first: a song that's listed after
 * it was sent has arrived, so it's settled, and can be added again once it's removed.
 */
export async function look(playlist: Playlist, song: Current) {
  let sent = await findSent(playlist.id, (each) => isSameSong(each, song.track));
  const songs = await songsIn(playlist);
  const isListed = songs.some((each) => isSameSong(each, song.track));
  if (isListed && sent.length) {
    await forgetSent(sent);
    release(addTo(playlist, playlistSongId(song)));
    sent = [];
  }
  return { songs, isListed, sent };
}

type Place = "present" | "adding" | "unsure" | "missing";

/**
 * Whether the playlist has the song, which Sonora would add again. Of several runs at the same time, only one gets
 * "missing", and may send it.
 */
async function placeFor(playlist: Playlist, song: Current): Promise<Place> {
  const id = playlistSongId(song);
  if (!canHold(playlist, song)) {
    const reason = isFile(id) ? "Your own files can't go in" : "Only your own files can go in";
    throw new SonoraError(`${reason} ${playlist.name}`, "refused");
  }
  const adding = addTo(playlist, id);
  // Before looking, or another run could fail in between, and this one wouldn't know that the song may be there. It's
  // remembered for a while after the song is added too, since the service may take a moment to list it.
  const isFirst = claim(adding);
  let place: Place = "adding";
  try {
    const { isListed, sent } = await look(playlist, song);
    if (isListed) place = "present";
    else if (isFirst) place = sent.length && !isConfirmed(`confirm ${adding}`) ? "unsure" : "missing";
    return place;
  } finally {
    if (isFirst && place !== "missing") release(adding);
  }
}

function whyNotAdded(place: Exclude<Place, "missing">, playlist: Playlist, song: Current) {
  if (place === "present") return `${songName(song)} is already in ${playlist.name}`;
  if (place === "adding") return `Already adding ${songName(song)} to ${playlist.name}`;
  return `${song.track.title} may already be in ${playlist.name}. Open it in Sonora to check, or run again to add`;
}

/** Sends the song, and waits until the service has added it. */
async function sendAdd(playlist: Playlist, song: Current) {
  const id = playlistSongId(song);
  // Before it's sent, since Raycast can stop a command halfway.
  await rememberSent(playlist.id, song.track).catch((error) => {
    release(addTo(playlist, id));
    throw error;
  });
  try {
    await send("playlist", "add", playlist.id, id);
  } catch (error) {
    release(addTo(playlist, id));
    if (!isUnanswered(error)) {
      await forgetSent(await findSent(playlist.id, (each) => each.id === id));
      throw error;
    }
    throw new SonoraError(
      `${songName(song)} may not have been added to ${playlist.name}. Open it in Sonora to check`,
      "unknown",
    );
  }
  release(removeOf(playlist, id));
}

/** Has Raycast go back to its main search as it closes, so a list isn't still there the next time it opens. */
const GO_BACK = { popToRootType: PopToRootType.Immediate };

/** Adds the song for a hotkey: it says so at once, then warns if that fails. */
export async function addToPlaylist(playlist: Playlist, song: Current) {
  const place = await placeFor(playlist, song);
  if (place !== "missing") return await showHUD(whyNotAdded(place, playlist, song));
  const adding = sendAdd(playlist, song).then(
    () => undefined,
    (error) => messageOf(error),
  );
  await showHUD(`Adding ${songName(song)} to ${playlist.name}`);
  const problem = await adding;
  if (problem) return await showHUD(`⚠️ ${problem}`);
  // Usually it's listed by now. If this fails, the next run looks again.
  await look(playlist, song).catch(() => {});
}

/** Adds the song from a list, which closes once the service has it. Otherwise it stays, to pick a playlist again. */
export async function addFromList(playlist: Playlist, song: Current) {
  try {
    const place = await placeFor(playlist, song);
    if (place !== "missing") {
      return await showHUD(whyNotAdded(place, playlist, song), place === "unsure" ? undefined : GO_BACK);
    }
    await showToast({ style: Toast.Style.Animated, title: `Adding to ${playlist.name}` });
    await sendAdd(playlist, song);
    await showHUD(`Added ${songName(song)} to ${playlist.name}`, GO_BACK);
    await look(playlist, song).catch(() => {});
  } catch (error) {
    await showError(error);
  }
}

/** Takes every copy of the song out of the playlist. It stays in the library. */
export async function removeFromPlaylist(playlist: Playlist, song: Current) {
  if (!song.track.id) throw new SonoraError("This song can't be removed from a playlist", "refused");
  try {
    await send("playlist", "remove", playlist.id, song.track.id);
  } catch (error) {
    if (error instanceof SonoraError && error.message.startsWith("Nothing found")) {
      throw new SonoraError(`This song isn't in ${playlist.name}`, "refused");
    }
    throw error;
  }
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** What someone can do about an error, if anything. */
export function fixFor(error: unknown) {
  const kind = error instanceof SonoraError ? error.kind : undefined;
  if (kind === "not-running") return { title: "Open Sonora", onAction: () => open(appPath()) };
  if (kind === "not-found") return { title: "Set Sonora's Location", onAction: () => openExtensionPreferences() };
  return undefined;
}

export async function showError(error: unknown) {
  // Only loaded once something fails, so commands don't start slower for it.
  const { showFailureToast } = await import("@raycast/utils");
  await showFailureToast(error, { title: messageOf(error), message: "", primaryAction: fixFor(error) });
}

/** Where the text next to each command's name is kept, since Raycast can't tell. */
const shown = () => join(environment.supportPath, "shown");

/**
 * Shows what `read` gives next to the running command's name in Raycast, or only the extension's name without any.
 * Raycast replaces that name with the text, so it's put back at the end. False if it couldn't be read, such as when
 * Sonora is closed.
 */
export function showBesideName(read: () => Promise<string | undefined>) {
  // Of two runs at the same time, the last one to show its text must also be the last one that read it.
  return oneAtATime(`show ${environment.commandName}`, async () => {
    let isRead = true;
    const text = await read().catch(() => void (isRead = false));
    await updateCommandMetadata({ subtitle: text ? `${text} · Sonora` : null });
    // Only now, so that a text Raycast didn't take is tried again.
    try {
      mkdirSync(shown(), { recursive: true });
      writeFileSync(join(shown(), environment.commandName), text ?? "");
    } catch {
      // It's then shown again by the next refresh.
    }
    return isRead;
  });
}

/** Whether that's the text next to this command's name. */
export function isShown(command: string, text = "") {
  try {
    return readFileSync(join(shown(), command), "utf8") === text;
  } catch {
    return false;
  }
}

/** The commands that show a song, or something about it, next to their name. */
export const SONG_COMMANDS = ["now-playing", "next-track", "previous-track", "toggle-like"] as const;
export type SongCommand = (typeof SONG_COMMANDS)[number];

/** How long Raycast gets to say that it started a command. */
const ANSWER_LIMIT = 5_000;

/**
 * Starts a command in the background, where it updates its text. False if Raycast refuses, because it's disabled.
 *
 * When a command is pressed several times in a row, Raycast sometimes starts the other one but never says so. Waiting on
 * would keep this run open forever, and until it ends, Raycast ignores every background start of this command.
 */
export async function refresh(name: string) {
  let timer: NodeJS.Timeout | undefined;
  const noAnswer = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(true), ANSWER_LIMIT);
  });
  const answer = launchCommand({ name, type: LaunchType.Background }).then(
    () => true,
    () => false,
  );
  const isStarted = await Promise.race([answer, noAnswer]);
  clearTimeout(timer);
  return isStarted;
}

/** Updates what these commands show next to their name. Now Playing starts the others itself, if they're out of date. */
export async function refreshSongs(names: readonly SongCommand[] = SONG_COMMANDS) {
  if (names.includes("now-playing") && (await refresh("now-playing"))) return;
  await Promise.all(names.filter((name) => name !== "now-playing").map((name) => refresh(name)));
}

/** Like `perform`, for actions that change what's playing. */
export async function performPlayback(action: () => Promise<string>, shownBy?: readonly SongCommand[]) {
  await perform(action);
  await refreshSongs(shownBy);
}

/** Runs a windowless command and shows the message it returns. */
export async function perform(action: () => Promise<string>) {
  try {
    await showHUD(await action());
  } catch (error) {
    await showError(error);
  }
}

/**
 * Like `perform`, for a list that's done after the action: Raycast goes back to its main search. If the action fails, the
 * list stays, to try again. `update` brings what other commands show up to date.
 */
export async function performFromList(action: () => Promise<string>, update?: () => Promise<unknown>) {
  let message: string | undefined;
  try {
    message = await action();
  } catch (error) {
    await showError(error);
  }
  // Going back ends this command, so the update has to come first.
  await update?.();
  if (message !== undefined) await showHUD(message, GO_BACK);
}
