import { environment, LaunchType } from "@raycast/api";
import { refresh } from "./sonora";
import { toggle } from "./toggle";

export default async function ToggleMute() {
  await toggle("mute", { on: "Muted", off: "Unmuted" });
  if (environment.launchType === LaunchType.Background) return;
  // Muting changes the level shown next to the Volume command.
  await refresh("volume");
}
