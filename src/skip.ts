import { environment, LaunchType } from "@raycast/api";
import { ask, Current, perform, Queue, refreshSongs, send, showBesideName } from "./sonora";
import { TEXTS } from "./texts";

/**
 * The songs around the current one, to tell whether a skip goes anywhere: Sonora reports success either way. Nothing if
 * they can't be read, or if another device is playing, since its queue may be incomplete. The skip then just goes ahead.
 */
async function around() {
  const queue = await ask<Queue>("queue").catch(() => undefined);
  return queue?.current?.uid === null ? undefined : queue;
}

export async function nextSong() {
  const queue = await around();
  if (queue && !queue.upcoming.length) {
    const hasSongs = queue.current || queue.previous.length;
    if (!hasSongs) throw new Error("Nothing is playing");
    const repeat = await ask<Current["repeat"]>("repeat").catch(() => undefined);
    if (repeat === "off" || repeat === "one") throw new Error("This is the last song in the queue");
  }
  await send("next");
  return "Next song";
}

async function previousSong() {
  const queue = await around();
  // Internet radio goes from the first station to the last one.
  if (queue && !queue.previous.length && !queue.current?.track.id?.startsWith("station:")) {
    if (!queue.current) throw new Error("Nothing is playing");
    await send("seek", "0:00");
    return "Back to the start: this is the first song";
  }
  // More than 3 seconds into a song, Sonora's "prev" restarts it instead of going back.
  await send("seek", "0:00");
  await send("prev");
  return "Previous song";
}

/** Skips to another song, or in the background only shows which one that would be. */
export async function skip(direction: "next" | "previous") {
  // A refresh must never skip.
  const isRefresh = environment.launchType === LaunchType.Background;
  if (!isRefresh) await perform(direction === "next" ? nextSong : previousSong);
  await showBesideName(TEXTS[`${direction}-track`]);
  if (isRefresh) return;
  await refreshSongs(["now-playing", direction === "next" ? "previous-track" : "next-track", "toggle-like"]);
}
