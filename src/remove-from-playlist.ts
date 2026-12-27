import { countCopies } from "./playlist-songs";
import { isConfirmed } from "./recent";
import {
  currentSong,
  isEditable,
  listPlaylists,
  perform,
  playlistSongId,
  removeFromPlaylist,
  songName,
} from "./sonora";

export default () =>
  perform(async () => {
    const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
    if (song.origin?.kind !== "playlist") throw new Error("This song isn't playing from a playlist");

    const { id } = song.origin;
    const playlist = playlists.find((each) => each.id === id);
    if (!playlist || !(await isEditable(playlist))) throw new Error("You can't remove songs from this playlist");

    const songId = playlistSongId(song);
    const copies = await countCopies(song.provider, id, songId);
    // Sonora can only remove every copy, so that takes a second run.
    if (copies > 1 && !(await isConfirmed(`remove ${id} ${songId}`))) {
      return `${song.track.title} is in ${playlist.name} ${copies} times. Run again to remove them all`;
    }

    await removeFromPlaylist(playlist, song);
    return `Removing ${songName(song)} from ${playlist.name}`;
  });
