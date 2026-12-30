import { environment, launchCommand, LaunchProps, LaunchType } from "@raycast/api";
import { perform, send, showBesideName } from "./sonora";
import { TEXTS } from "./texts";

/** Reads "50", "50%", "+5" or "-5". */
function parse(text: string) {
  const match = /^([+-]?)(\d{1,3})%?$/.exec(text.trim());
  if (!match || Number(match[2]) > 100) throw new Error("Enter 0 to 100, or a step like +5 or -5");
  return `${match[1]}${Number(match[2])}`;
}

export default async function Volume({ arguments: { level } }: LaunchProps<{ arguments: Arguments.Volume }>) {
  if (environment.launchType === LaunchType.Background) {
    await showBesideName(TEXTS.volume);
    return;
  }
  await perform(async () => {
    if (level?.trim()) await send("volume", parse(level));
    return `Volume ${await TEXTS.volume()}`;
  });
  await showBesideName(TEXTS.volume);
  // Setting a level also unmutes, which Toggle Mute shows. It fails if that command is disabled.
  await launchCommand({ name: "toggle-mute", type: LaunchType.Background }).catch(() => {});
}
