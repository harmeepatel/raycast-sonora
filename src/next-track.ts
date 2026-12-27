import { performPlayback, send } from "./sonora";

export default () =>
  performPlayback(async () => {
    await send("next");
    return "Next song";
  });
