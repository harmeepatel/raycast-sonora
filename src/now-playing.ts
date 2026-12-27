import { environment, launchCommand, LaunchType, updateCommandMetadata } from "@raycast/api";
import { ask, Current, showError, songName } from "./sonora";

/** Shows the song next to the command's name in Raycast. */
async function showSong() {
  const current = await ask<Current | null>("current");
  const paused = current?.state === "paused" || current?.state === "idle";
  await updateCommandMetadata({ subtitle: current && `${paused ? "⏸ " : ""}${songName(current)}` });
}

export default async function NowPlaying() {
  if (environment.launchType === LaunchType.Background) {
    // Sonora may be closed, which isn't worth a message here.
    await showSong().catch(() => updateCommandMetadata({ subtitle: null }));
    return;
  }
  try {
    await showSong();
    // The queue opens on the current song, with its album art.
    await launchCommand({ name: "queue", type: LaunchType.UserInitiated });
  } catch (error) {
    await updateCommandMetadata({ subtitle: null });
    await showError(error);
  }
}
