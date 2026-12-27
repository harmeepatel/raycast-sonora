import { currentSong, editablePlaylists, perform, removeFromPlaylist, songName } from "./sonora";

export default () =>
  perform(async () => {
    const [song, playlists] = await Promise.all([currentSong(), editablePlaylists()]);
    if (song.origin?.kind !== "playlist") throw new Error("This song isn't playing from a playlist");

    const { id } = song.origin;
    const playlist = playlists.find((each) => each.id === id);
    if (!playlist) throw new Error("You can't remove songs from this playlist");

    await removeFromPlaylist(playlist, song);
    return `Removing ${songName(song)} from ${playlist.name}`;
  });
