import { performPlayback, send } from "./sonora";

export default () =>
  performPlayback(async () => {
    // More than 3 seconds into a song, Sonora's "prev" restarts it instead of going back.
    await send("seek", "0:00");
    await send("prev");
    return "Previous song";
  });
