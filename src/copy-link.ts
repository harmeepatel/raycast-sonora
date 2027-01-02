import { Clipboard } from "@raycast/api";
import { currentSong, linkOf, perform, songName } from "./sonora";

export default () =>
  perform(async () => {
    const song = await currentSong();
    const link = linkOf(song);
    // Jellyfin's is on your own server, which wouldn't work for others and shows them its address.
    if (!link || song.provider === "jellyfin") throw new Error("This song has no link to share");
    await Clipboard.copy(link);
    return `Copied link to ${songName(song)}`;
  });
