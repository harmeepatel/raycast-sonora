import { LaunchProps } from "@raycast/api";
import { currentSong, listPlaylists, perform, send, songName } from "./sonora";

export default ({ arguments: { name } }: LaunchProps<{ arguments: { name: string } }>) =>
  perform(async () => {
    const title = name.trim();
    if (!title) throw new Error("Enter a name for the playlist");

    const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
    if (!song.track.id) throw new Error("This song can't be added to a playlist");
    // Most likely a second press, which would otherwise leave two playlists alike.
    if (playlists.some((each) => each.owned && each.name.toLowerCase() === title.toLowerCase())) {
      throw new Error(`You already have a playlist called ${title}`);
    }

    const local = song.provider === "local" ? ["--local"] : [];
    // "--" keeps a name that starts with a dash from being read as an option.
    await send("playlist", "create", ...local, `--tracks=${song.track.id}`, "--", title);
    return `Creating ${title} with ${songName(song)}`;
  });
