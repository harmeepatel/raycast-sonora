import { ask, Current, performPlayback, send } from "./sonora";

export default () =>
  performPlayback(async () => {
    const current = await ask<Current | null>("current");
    const playing = current?.state === "playing" || current?.state === "loading";
    await send(playing ? "pause" : "play");
    return playing ? "Paused" : "Playing";
  }, ["now-playing"]);
