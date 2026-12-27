import { perform, send } from "./sonora";

export default () =>
  perform(async () => {
    await send("prev");
    return "Previous song";
  });
