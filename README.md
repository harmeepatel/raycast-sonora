<div align="center">

<img src="assets/sonora.png" width="96" alt="Sonora icon">

# Sonora for Raycast

Control the [Sonora](https://sonorahq.org) music player without leaving your keyboard.

**[Get Sonora](https://sonorahq.org)** · [Sonora on GitHub](https://github.com/sonorahq/sonora) · [Get Raycast](https://www.raycast.com)

</div>

Search for music, see what's playing, manage the queue, change the volume and add the current song to your playlists, all from [Raycast](https://www.raycast.com). It works with the music services you've connected in Sonora.

## Screenshots

**Now Playing and Queue:** both open here, with the current song, its album art and what's next.

<img src="media/queue.webp" width="720" alt="The queue in Raycast, with the current song and its album art above the songs that are next">

**Volume:** the current level shows next to the command. Type a new level, or a step like `-5`.

<img src="media/volume.webp" width="720" alt="The Volume command in Raycast's search, showing 100% with -5 typed as the new level">

## Commands

### Search and queue

| Command          | What it does                                                                 |
| ---------------- | ---------------------------------------------------------------------------- |
| **Search Music** | Find songs, albums, artists and playlists, then play, queue or open them     |
| **Now Playing**  | See the current song next to the command, and its album art when you open it |
| **Queue**        | See what's playing and what's next, then play, reorder or remove songs       |

### Playback

| Command            | What it does                                                               |
| ------------------ | -------------------------------------------------------------------------- |
| **Play / Pause**   | Pause or resume playback                                                   |
| **Next Song**      | Skip to the next song                                                      |
| **Previous Song**  | Go back to the previous song                                               |
| **Toggle Shuffle** | Turn shuffle on or off                                                     |
| **Cycle Repeat**   | Switch repeat between off, all and one                                     |
| **Volume**         | Set the volume, such as `40`, or change it by a step, such as `+5` or `-5` |
| **Toggle Mute**    | Mute or unmute Sonora                                                      |

### Current song

| Command                | What it does                    |
| ---------------------- | ------------------------------- |
| **Like / Unlike Song** | Like or unlike the current song |
| **Copy Song Link**     | Copy a link to the current song |

### Playlists

| Command                                  | What it does                                                                             |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| **Open Playlist**                        | Find a playlist, then play it or open it in Sonora                                       |
| **Add Current Song to Playlist**         | Add the current song to a playlist you pick                                              |
| **Add Current Song to Default Playlist** | Add the current song to your default playlist in one step                                |
| **Set Default Playlist**                 | Choose your default playlist                                                             |
| **Create Playlist from Current Song**    | Start a new playlist with the current song in it                                         |
| **Remove Current Song from Playlist**    | Take the current song out of the playlist it's playing from, and keep it in your library |

### Services

| Command                  | What it does                                              |
| ------------------------ | --------------------------------------------------------- |
| **Switch Music Service** | Change which of your connected music services Sonora uses |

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

## Performance

Most commands show their message in about 10 ms, and every list is ready in about 20 ms.

| Command                                                               | Typical  | Slowest |
| --------------------------------------------------------------------- | -------- | ------- |
| **Now Playing**                                                       | 8 ms     | 9 ms    |
| **Play / Pause, Like, Shuffle, Repeat, Mute, Volume**                 | 9 ms     | 11 ms   |
| **Next Song, Previous Song**                                          | 10 ms    | 12 ms   |
| **Create Playlist from Current Song**                                 | 10 ms    | 10 ms   |
| **Remove Current Song from Playlist** (213 songs)                     | 11 ms    | 16 ms   |
| **Add Current Song to Default Playlist** (213 songs)                  | 12 ms    | 17 ms   |
| **Search Music** (until you can type)                                 | 9 ms     | 12 ms   |
| **Switch Music Service, Open Playlist**                               | 14–15 ms | 21 ms   |
| **Queue** (91 songs)                                                  | 19 ms    | 26 ms   |
| **Set Default Playlist, Add Current Song to Playlist** (47 playlists) | 20–21 ms | 29 ms   |

Commands are quick because they talk straight to the running app. Reading the volume that way takes 0.3 ms, compared with 14 ms through Sonora's command line.

### How it was measured

- Each command ran 30 times, taking turns with the others. Typical is the median.
- Each run was a new process, using the Node.js that comes with Raycast and the production build of the extension.
- The clock starts when the command's code begins to load. It stops when the command asks Raycast to show its message, or when its list has finished loading.
- Sonora was really running, but only requests that read something reached it. Requests that change something were swapped for a small read.
- Measured on an Intel Core i9-9880H MacBook Pro with macOS 15.8.3, Sonora 0.55.2 and Node.js 22.23.5.

The times don't include Raycast starting the command and drawing its window, or Sonora and your music service carrying out a change. Search results and **Copy Song Link** aren't listed because they wait for the internet, which takes a second or more.

### Measure it yourself

1. Download the code as described in [Install](#install), and run `npm install` in its folder.
2. Open Sonora and play a song. You can pause it.
3. Run:

   ```bash
   npm run benchmark
   ```

It takes about a minute and doesn't change your music, queue or playlists. To choose how often each command runs, and which of your playlists the add and remove commands use:

```bash
npm run benchmark -- 30 "My Playlist"
```

Larger playlists take longer to check for a song. The code that measures is in [scripts](scripts).
