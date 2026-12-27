import { LaunchProps } from "@raycast/api";
import { claim, release } from "./recent";
import { currentSong, isFile, listPlaylists, perform, playlistSongId, send, songName } from "./sonora";

export default ({ arguments: { name } }: LaunchProps<{ arguments: { name: string } }>) =>
  perform(async () => {
    const title = name.trim();
    if (!title) throw new Error("Enter a name for the playlist");

    const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
    const id = playlistSongId(song);
    if (playlists.some((each) => each.owned && each.name.toLowerCase() === title.toLowerCase())) {
      throw new Error(`You already have a playlist called ${title}`);
    }

    // Most likely a second press: a new playlist takes a moment to join the list checked above.
    const creating = `create ${title.toLowerCase()}`;
    if (!(await claim(creating))) throw new Error(`${title} was just created`);

    const local = isFile(id) ? ["--local"] : [];
    // "--" keeps a name that starts with a dash from being read as an option.
    try {
      await send("playlist", "create", ...local, `--tracks=${id}`, "--", title);
    } catch (error) {
      await release(creating);
      throw error;
    }
    return `Creating ${title} with ${songName(song)}`;
  });
