import { environment, LaunchType } from "@raycast/api";
import { ask, performPlayback, Queue, send, showBesideName, songName } from "./sonora";

/** Shows the song a skip would play next to the command's name. */
async function showTarget(direction: "next" | "previous") {
  const { previous, upcoming } = await ask<Queue>("queue");
  const target = direction === "next" ? upcoming[0] : previous.at(-1);
  await showBesideName(target && songName(target));
}

/** Skips to another song, or in the background only shows which one that would be. */
export async function skip(direction: "next" | "previous") {
  const show = () => showTarget(direction).catch(() => showBesideName());
  // A refresh must never skip.
  if (environment.launchType === LaunchType.Background) return show();

  await performPlayback(async () => {
    if (direction === "next") {
      await send("next");
      return "Next song";
    }
    // More than 3 seconds into a song, Sonora's "prev" restarts it instead of going back.
    await send("seek", "0:00");
    await send("prev");
    return "Previous song";
  }, ["now-playing", direction === "next" ? "previous-track" : "next-track", "toggle-like"]);
  await show();
}
