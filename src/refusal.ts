import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { LOG, OLD_LOG } from "./platform";

/** Apple Music usually answers within a second. */
const WAIT = 8_000;
const CHECK_EVERY = 200;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Where the log ends now, or nothing if there is no log. */
export function logEnd() {
  return statSync(LOG, { throwIfNoEntry: false })?.size;
}

/** What a log says from a place on. */
function readFrom(path: string, start: number) {
  const log = openSync(path, "r");
  try {
    const buffer = Buffer.alloc(Math.max(fstatSync(log).size - start, 0));
    return buffer.toString("utf8", 0, readSync(log, buffer, 0, buffer.length, start));
  } finally {
    closeSync(log);
  }
}

/** What Sonora logged since the log ended at `start`. */
function logSince(start: number) {
  if ((logEnd() ?? 0) >= start) return readFrom(LOG, start);
  // Shorter than before means Sonora started a new log. If the last one was full, it kept that.
  const rest = existsSync(OLD_LOG) ? readFrom(OLD_LOG, start) : "";
  return rest + readFrom(LOG, 0);
}

/** What Apple Music's answer to an added song starts with, in the log. The other services don't log theirs. */
const accepted = (playlistId: string) => `POST /me/library/playlists/${playlistId}/tracks answered 2`;

/** What a line in the log says about a song sent to the playlist. Nothing if it's about something else. */
function answerIn(line: string, playlistId: string) {
  if (line.includes(accepted(playlistId))) return "accepted";
  const error = line.split("library: cannot add track to playlist: ")[1];
  if (error === undefined) return undefined;
  // Only Apple Music's errors say which playlist they're about.
  const about = /\/me\/library\/playlists\/([^/\s]+)\/tracks/.exec(error)?.[1];
  if (about && about !== playlistId) return undefined;
  // Any other error, like no connection, can also come after the song was added.
  return about && / answered 4\d\d /.test(error) ? "refused" : "unclear";
}

/**
 * What the service did with a song sent to a playlist. `start` is where the log ended before that. Sonora changes one
 * playlist at a time, so the first answer is this song's.
 */
export async function answerToAdd(playlistId: string, start: number) {
  try {
    for (let waited = 0; waited < WAIT; waited += CHECK_EVERY) {
      // The last one may not be finished.
      for (const line of logSince(start).split("\n").slice(0, -1)) {
        const answer = answerIn(line, playlistId);
        if (answer) return answer;
      }
      await sleep(CHECK_EVERY);
    }
  } catch {
    // Without a log there is nothing to go by.
  }
  return "unknown";
}

/**
 * When Apple Music accepted songs for the playlist after a time, by Sonora's log, and since when the log goes back. In
 * milliseconds, but whole seconds. Without a log, that's NaN.
 */
export function loggedAdds(playlistId: string, after: number) {
  const read = (path: string) => {
    try {
      return readFileSync(path, "latin1");
    } catch {
      return "";
    }
  };
  const timeOf = (log: string, at: number) => Date.parse(/^\[([^ \]]+)/.exec(log.slice(at, at + 40))?.[1] ?? "");
  let log = read(LOG);
  // Sonora starts a new log once it's large, and keeps the last one. When it starts, it only keeps its last 5 runs.
  if (!(timeOf(log, 0) <= after)) log = read(OLD_LOG) + log;

  const times: number[] = [];
  const text = accepted(playlistId);
  for (let at = log.indexOf(text); at >= 0; at = log.indexOf(text, at + 1)) {
    times.push(timeOf(log, log.lastIndexOf("\n", at) + 1));
  }
  // A page that's open is read again within the same second, so that one counts as before.
  return { since: timeOf(log, 0), times: times.filter((time) => time > after) };
}
