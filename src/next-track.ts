import { perform, send } from "./sonora";

export default () =>
  perform(async () => {
    await send("next");
    return "Next song";
  });
