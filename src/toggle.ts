import { environment, LaunchType } from "@raycast/api";
import { oneAtATime } from "./recent";
import { ask, perform, send, showBesideName } from "./sonora";
import { TEXTS } from "./texts";

/** Switches a Sonora setting, or in the background only shows its state next to the command's name. */
export async function toggle(setting: "mute" | "shuffle" | "like", messages: { on: string; off: string }) {
  // A refresh must never switch anything.
  if (environment.launchType !== LaunchType.Background) {
    await perform(() =>
      oneAtATime(setting, async () => {
        const on = !(await ask<boolean>(setting));
        await send(setting, on ? "on" : "off");
        return on ? messages.on : messages.off;
      }),
    );
  }
  await showBesideName(TEXTS[`toggle-${setting}`]);
}
