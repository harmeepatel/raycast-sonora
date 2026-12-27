import { ask, Current, perform, send } from "./sonora";

const NEXT = { off: "all", all: "one", one: "off" } as const;
const LABEL = { off: "Repeat off", all: "Repeat all", one: "Repeat one" };

export default () =>
  perform(async () => {
    const next = NEXT[await ask<Current["repeat"]>("repeat")];
    await send("repeat", next);
    return LABEL[next];
  });
