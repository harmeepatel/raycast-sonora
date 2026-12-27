import { currentSong, listPlaylists, perform, removeFromPlaylist, songName } from "./sonora";

export default () =>
  perform(async () => {
    const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
    if (song.origin?.kind !== "playlist") throw new Error("This song isn't playing from a playlist");

    const { id } = song.origin;
    const playlist = playlists.find((each) => each.id === id);
    // Sonora reports success before the service refuses, so stop here for playlists that aren't yours.
    if (!playlist?.owned) throw new Error("You can only remove songs from your own playlists");

    await removeFromPlaylist(playlist, song);
    return `Removing ${songName(song)} from ${playlist.name}`;
  });
