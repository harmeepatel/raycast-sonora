import { LaunchProps, showHUD } from "@raycast/api";
import { claim, release } from "./recent";
import {
  createPlaylist,
  currentSong,
  isUnanswered,
  listPlaylists,
  messageOf,
  perform,
  playlistSongId,
  songName,
} from "./sonora";

export default async ({ arguments: { name } }: LaunchProps<{ arguments: Arguments.CreatePlaylist }>) => {
  const title = name.trim();
  let creation: Promise<string | undefined> | undefined;
  await perform(async () => {
    if (!title) throw new Error("Enter a name for the playlist");

    const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
    const id = playlistSongId(song);
    if (playlists.some((each) => each.owned && each.name.toLowerCase() === title.toLowerCase())) {
      throw new Error(`You already have a playlist called ${title}`);
    }

    // Most likely a second press: a new playlist takes a moment to join the list checked above.
    const creating = `create ${title.toLowerCase()}`;
    if (!claim(creating)) throw new Error(`Already creating ${title}. If it doesn't appear, try again in 30 seconds`);

    // The service takes a moment, so the message doesn't wait for it.
    creation = createPlaylist(title, id).then(
      () => undefined,
      (error) => {
        // It may have been created, with or without its song.
        if (isUnanswered(error)) return `${title} may be missing or empty. Check it in Sonora`;
        release(creating);
        return `${title} wasn't created: ${messageOf(error)}`;
      },
    );
    return `Creating ${title} with ${songName(song)}`;
  });
  const problem = await creation;
  if (problem) await showHUD(`⚠️ ${problem}`);
};
