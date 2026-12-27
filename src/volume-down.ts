import { ask, perform, send } from "./sonora";

export default () =>
  perform(async () => {
    await send("volume", "-10");
    return `Volume ${await ask<number>("volume")}%`;
  });
