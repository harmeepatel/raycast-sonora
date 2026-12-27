import { ask, perform, send } from "./sonora";

export default () =>
  perform(async () => {
    const muted = await ask<boolean>("mute");
    await send("mute", muted ? "off" : "on");
    return muted ? "Unmuted" : "Muted";
  });
