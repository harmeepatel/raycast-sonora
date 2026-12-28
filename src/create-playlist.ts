import { LaunchProps } from "@raycast/api";
import { rememberCreated } from "./added";
import { claim, release } from "./recent";
import { createPlaylist, currentSong, listPlaylists, perform, playlistSongId, songName } from "./sonora";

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
    if (!claim(creating)) throw new Error(`${title} was just created`);

    try {
      await createPlaylist(title, id);
      rememberCreated(title, { ...song.track, id });
    } catch (error) {
      release(creating);
      throw error;
    }
    return `Creating ${title} with ${songName(song)}`;
  });
