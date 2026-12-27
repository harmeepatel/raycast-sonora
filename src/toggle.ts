import { environment, LaunchType, updateCommandMetadata } from "@raycast/api";
import { ask, perform, send } from "./sonora";

/** Shows the state next to the command's name. This replaces the extension's name there, so it's repeated. */
function showState(on: boolean) {
  return updateCommandMetadata({ subtitle: `Sonora · ${on ? "On" : "Off"}` });
}

/** Switches a Sonora setting, or in the background only shows its state. */
export async function toggle(setting: "mute" | "shuffle", messages: { on: string; off: string }) {
  if (environment.launchType === LaunchType.Background) {
    // Sonora may be closed, which isn't worth a message here.
    await ask<boolean>(setting).then(showState, () => updateCommandMetadata({ subtitle: null }));
    return;
  }
  await perform(async () => {
    const on = !(await ask<boolean>(setting));
    await send(setting, on ? "on" : "off");
    await showState(on);
    return on ? messages.on : messages.off;
  });
}
