import { ask, Current, performPlayback, send } from "./sonora";

const NEXT = { off: "all", all: "one", one: "off" } as const;
const LABEL = { off: "Repeat off", all: "Repeat all", one: "Repeat one" };

export default () =>
  performPlayback(async () => {
    const next = NEXT[await ask<Current["repeat"]>("repeat")];
    await send("repeat", next);
    return LABEL[next];
    // Decides what follows the last song.
  }, ["next-track"]);
