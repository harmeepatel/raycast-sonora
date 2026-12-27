import { ask, Current, perform, send } from "./sonora";

export default () =>
  perform(async () => {
    const current = await ask<Current | null>("current");
    const playing = current?.state === "playing" || current?.state === "loading";
    await send(playing ? "pause" : "play");
    return playing ? "Paused" : "Playing";
  });
