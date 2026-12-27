import { ask, perform, send } from "./sonora";

export default () =>
  perform(async () => {
    const on = await ask<boolean>("shuffle");
    await send("shuffle", on ? "off" : "on");
    return on ? "Shuffle off" : "Shuffle on";
  });
