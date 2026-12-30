import { environment, launchCommand, LaunchType } from "@raycast/api";
import { ask, Current, isShown, showBesideName, showError, songName } from "./sonora";
import { TEXTS } from "./texts";

async function songNow() {
  const current = await ask<Current | null>("current");
  const isPaused = current?.state === "paused" || current?.state === "idle";
  return current ? `${isPaused ? "⏸ " : ""}${songName(current)}` : undefined;
}

/**
 * Starts the other commands whose text is out of date, since each can only change its own. Starting one costs Raycast far
 * more than asking Sonora, so this one asks for all of them, instead of each starting to find that nothing changed.
 */
async function refreshOthers(isOpen: boolean) {
  const names = Object.keys(TEXTS) as (keyof typeof TEXTS)[];
  const texts = await Promise.all(names.map((name) => (isOpen ? TEXTS[name]() : undefined)));
  const outdated = names.filter((name, index) => !isShown(name, texts[index]));
  // Raycast refuses to start a command that is disabled. Whatever the reason, its text stays out of date, so the next
  // refresh tries again.
  await Promise.all(outdated.map((name) => launchCommand({ name, type: LaunchType.Background }).catch(() => {})));
}

export default async function NowPlaying() {
  const isOpen = await showBesideName(songNow);
  if (environment.launchType === LaunchType.Background) {
    // If Sonora stops answering halfway, the next refresh is soon enough.
    await refreshOthers(isOpen).catch(() => {});
    return;
  }
  try {
    await ask("current");
    // The queue opens on the current song, with its album art.
    await launchCommand({ name: "queue", type: LaunchType.UserInitiated });
  } catch (error) {
    await showError(error);
  }
}
