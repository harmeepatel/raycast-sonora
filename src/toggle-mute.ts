import { launchCommand, LaunchType } from "@raycast/api";
import { ask, perform, send } from "./sonora";

export default async function ToggleMute() {
  await perform(async () => {
    const muted = await ask<boolean>("mute");
    await send("mute", muted ? "off" : "on");
    return muted ? "Unmuted" : "Muted";
  });
  // Muting changes the level shown next to the Volume command. It fails if that command is disabled.
  await launchCommand({ name: "volume", type: LaunchType.Background }).catch(() => {});
}
