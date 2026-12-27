# Sonora for Raycast

Control the [Sonora](https://sonorahq.org) music player from Raycast.

- **Search:** Search Music finds songs, albums, artists and playlists to play, play next, queue or open in Sonora
- **Now Playing:** shows the current song next to the command's name, and its album art when you open it
- **Queue:** see what's playing and what's next with album art, then play, reorder or remove songs, or clear the queue
- **Playback:** Play / Pause, Next Song, Previous Song, Toggle Shuffle, Cycle Repeat, Toggle Mute, Volume
- **Songs:** Like / Unlike Song, Copy Song Link
- **Playlists:** Open Playlist, Add Current Song to Playlist, Add Current Song to Default Playlist, Set Default Playlist, Create Playlist from Current Song, Remove Current Song from Playlist
- **Services:** Switch Music Service, between the ones you've connected in Sonora

## Install

You need macOS, [Raycast](https://www.raycast.com), [Sonora](https://sonorahq.org) and [Node.js](https://nodejs.org) 22.22.2 or newer.

1. Download the code: on this page, choose **Code → Download ZIP** and unzip it, or clone the repository.
2. In Terminal, go to the downloaded folder and run:

   ```bash
   npm install && npm run dev
   ```

3. When the Sonora commands appear in Raycast, press `Ctrl+C` in Terminal. They stay installed.

To update, download the latest code and run the same command again.

## Set up

Assign hotkeys to the commands you use most in Raycast Settings → Extensions → Sonora.

To choose your default playlist, run **Set Default Playlist** and pick one. Its name shows next to **Add Current Song to Default Playlist**. Each music service has its own default.

To change the volume, type a level after **Volume**, such as `40`, or a step like `+5` or `-5`. The current level shows next to the command's name. Run it once to turn that on.

**Toggle Mute** and **Toggle Shuffle** show whether they're on in the same way, **Like / Unlike Song** shows whether you like the current song, and **Now Playing**, **Next Song** and **Previous Song** show their song. Run each once to turn that on. Changes made in Sonora can take up to 30 seconds to show, and a new song up to 15.

## Good to know

- Sonora has to be running. Commands go straight to the app, or through the command line built into it.
- Playing or opening a playlist from the list works with Apple Music, Spotify, Tidal, Deezer, YouTube Music and SoundCloud, but not with playlists of your own files.
- Playlists you can't change, such as ones you follow, aren't offered for adding songs.
- A song that's already in a playlist isn't added again. The same song from another album counts too, if its title, artists and length match. This relies on the copy of your playlists Sonora saves on your Mac, so for a playlist it hasn't saved yet, such as a new one, you're asked to run the command again to add the song. Opening the playlist once in Sonora saves it.
- Removing a song shows a message with **Undo** in Sonora for a few seconds. Running the command again meanwhile does nothing, and if another song has started, you're asked to run it once more.
- Removing a song takes out every copy of it. When there's more than one, Raycast tells you and waits for you to run the command again.
- Copy Song Link works with Apple Music, Spotify, Tidal, Deezer and YouTube Music. Your own files and uploads have no link to share.
- Switching services stops the music and clears the queue, so Raycast asks first.
- If Sonora isn't in `/Applications`, set its location in the extension's settings.

## Development

`npm run dev` reloads the extension as you edit. `npm run build` checks that it builds.

## License

[MIT](LICENSE). This is an unofficial extension, not affiliated with Sonora or Raycast. The Sonora name and icon belong to the Sonora project.
