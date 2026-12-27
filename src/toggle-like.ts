import { ask, perform, send } from "./sonora";

export default () =>
  perform(async () => {
    const liked = await ask<boolean>("like");
    await send("like", liked ? "off" : "on");
    return liked ? "Unliked" : "Liked";
  });
