import { LaunchProps } from "@raycast/api";
import { claim, release } from "./recent";
import { currentSong, listPlaylists, perform, send, songName } from "./sonora";

export default ({ arguments: { name } }: LaunchProps<{ arguments: { name: string } }>) =>
  perform(async () => {
    const title = name.trim();
    if (!title) throw new Error("Enter a name for the playlist");

    const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
    if (!song.track.id) throw new Error("This song can't be added to a playlist");
    if (playlists.some((each) => each.owned && each.name.toLowerCase() === title.toLowerCase())) {
      throw new Error(`You already have a playlist called ${title}`);
    }

    // Most likely a second press: a new playlist takes a moment to join the list checked above.
    const creating = `create ${title.toLowerCase()}`;
    if (!(await claim(creating))) throw new Error(`${title} was just created`);

    const local = song.provider === "local" ? ["--local"] : [];
    // "--" keeps a name that starts with a dash from being read as an option.
    try {
      await send("playlist", "create", ...local, `--tracks=${song.track.id}`, "--", title);
    } catch (error) {
      await release(creating);
      throw error;
    }
    return `Creating ${title} with ${songName(song)}`;
  });
