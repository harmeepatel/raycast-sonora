import { closeSync, fstatSync, openSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Sonora's log, the only place that tells how a playlist change ended. */
const LOG = join(homedir(), "Library/Caches/sonora/sonora.log");
/** Apple Music usually answers within a second. */
const WAIT = 8_000;
const CHECK_EVERY = 200;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Where the log ends now, or nothing if there is no log. */
export function logEnd() {
  return statSync(LOG, { throwIfNoEntry: false })?.size;
}

function readFrom(start: number) {
  const log = openSync(LOG, "r");
  try {
    const { size } = fstatSync(log);
    // Shorter than before means Sonora started a new log.
    const from = size < start ? 0 : start;
    const buffer = Buffer.alloc(size - from);
    return buffer.toString("utf8", 0, readSync(log, buffer, 0, buffer.length, from));
  } finally {
    closeSync(log);
  }
}

/** Whether the service turned down a song sent to a playlist. `start` is where the log ended before that. */
export async function isAddRefused(playlistId: string, start: number) {
  const accepted = `POST /me/library/playlists/${playlistId}/tracks answered 2`;
  try {
    for (let waited = 0; waited < WAIT; waited += CHECK_EVERY) {
      const log = readFrom(start);
      if (log.includes("library: cannot add track to playlist")) return true;
      // Only Apple Music logs this. For the others, no refusal in time counts as accepted.
      if (log.includes(accepted)) return false;
      await sleep(CHECK_EVERY);
    }
  } catch {
    // Without a log there is nothing to go by.
  }
  return false;
}
