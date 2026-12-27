import { countCopies } from "./playlist-songs";
import { ageOf, claim, release } from "./recent";
import { currentSong, editablePlaylists, perform, playlistSongId, removeFromPlaylist, songName } from "./sonora";

export default () =>
  perform(async () => {
    const [song, playlists] = await Promise.all([currentSong(), editablePlaylists()]);
    if (song.origin?.kind !== "playlist") throw new Error("This song isn't playing from a playlist");

    const { id } = song.origin;
    const playlist = playlists.find((each) => each.id === id);
    if (!playlist) throw new Error("You can't remove songs from this playlist");

    const songId = playlistSongId(song);
    const copies = await countCopies(song.provider, id, songId);
    if (copies > 1) {
      // Sonora can only remove every copy, so that takes a second run. One right after is an accidental double press.
      const asking = `remove ${id} ${songId}`;
      if ((await claim(asking)) || (await ageOf(asking)) < 1_000) {
        return `${song.track.title} is in ${playlist.name} ${copies} times. Run again to remove them all`;
      }
      await release(asking);
    }

    await removeFromPlaylist(playlist, song);
    return `Removing ${songName(song)} from ${playlist.name}`;
  });
