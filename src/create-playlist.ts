import { LaunchProps } from "@raycast/api";
import { rememberCreated } from "./added";
import { claim, release } from "./recent";
import { createPlaylist, currentSong, isUnanswered, listPlaylists, perform, playlistSongId, songName } from "./sonora";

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
    if (!claim(creating)) throw new Error(`Already creating ${title}. If it doesn't appear, try again in 30 seconds`);

    try {
      await createPlaylist(title, id);
      rememberCreated(title, { ...song.track, id });
    } catch (error) {
      // Without an answer, it may have been created.
      if (!isUnanswered(error)) release(creating);
      throw error;
    }
    return `Creating ${title} with ${songName(song)}`;
  });
