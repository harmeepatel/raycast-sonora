import { execFile } from "node:child_process";
import { getPreferenceValues, open, openExtensionPreferences, showHUD, showToast, Toast } from "@raycast/api";

export type Current = {
  state: "playing" | "paused" | "loading" | "idle";
  track: { id: string | null; title: string; artists: string[] };
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  provider: string | null;
  /** Where the song was played from. */
  origin: { kind: string; id: string; name: string | null } | null;
};

export type Playlist = { id: string; name: string; public: boolean; owned: boolean };

/** Exit code of the `sonora` command when the app isn't open. */
const NOT_RUNNING = 3;

class SonoraError extends Error {
  constructor(
    message: string,
    readonly kind: "not-running" | "not-found" | "refused",
  ) {
    super(message);
  }
}

function appPath() {
  return getPreferenceValues<{ sonoraApp?: string }>().sonoraApp?.trim() || "/Applications/Sonora.app";
}

/** Runs Sonora's own command line, which talks to the running app over a local socket. */
function run(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(`${appPath()}/Contents/MacOS/sonora`, args, { timeout: 15_000 }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      if (error.code === "ENOENT") return reject(new SonoraError("Sonora isn't installed there", "not-found"));
      if (error.code === NOT_RUNNING) return reject(new SonoraError("Sonora isn't running", "not-running"));
      const reason = error.killed ? "Sonora took too long to answer" : stderr.trim().replace(/^sonora: /, "");
      reject(new SonoraError(reason || "Sonora refused the command", "refused"));
    });
  });
}

/** For commands that only answer with success or failure. */
export async function send(...args: string[]): Promise<void> {
  await run(args);
}

/** For commands that answer with a value. */
export async function ask<T>(...args: string[]): Promise<T> {
  return JSON.parse(await run(["--json", ...args])) as T;
}

export async function currentSong(): Promise<Current> {
  const current = await ask<Current | null>("current");
  if (!current) throw new SonoraError("Nothing is playing", "refused");
  return current;
}

export function listPlaylists() {
  return ask<Playlist[]>("playlist", "list");
}

/** Your own playlists first: those followed from someone else usually can't be changed. */
export function ownedFirst(playlists: Playlist[]) {
  return playlists.toSorted((a, b) => Number(b.owned) - Number(a.owned));
}

export function songName({ track }: Current) {
  return track.artists.length ? `${track.title} – ${track.artists.join(", ")}` : track.title;
}

export async function addToPlaylist(playlist: Pick<Playlist, "id">, song: Current) {
  if (!song.track.id) throw new SonoraError("This song can't be added to a playlist", "refused");
  await send("playlist", "add", playlist.id, song.track.id);
}

/** Takes every copy of the song out of the playlist. It stays in the library. */
export async function removeFromPlaylist(playlist: Playlist, song: Current) {
  if (!song.track.id) throw new SonoraError("This song can't be removed from a playlist", "refused");
  try {
    await send("playlist", "remove", playlist.id, song.track.id);
  } catch (error) {
    if (error instanceof SonoraError && error.message.startsWith("nothing found")) {
      throw new SonoraError(`This song isn't in ${playlist.name}`, "refused");
    }
    throw error;
  }
}

export async function showError(error: unknown) {
  const kind = error instanceof SonoraError ? error.kind : undefined;
  await showToast({
    style: Toast.Style.Failure,
    title: error instanceof Error ? error.message : String(error),
    primaryAction:
      kind === "not-running"
        ? { title: "Open Sonora", onAction: () => open(appPath()) }
        : kind === "not-found"
          ? { title: "Set Sonora's Location", onAction: () => openExtensionPreferences() }
          : undefined,
  });
}

/** Runs a windowless command and shows the message it returns. */
export async function perform(action: () => Promise<string>) {
  try {
    await showHUD(await action());
  } catch (error) {
    await showError(error);
  }
}
