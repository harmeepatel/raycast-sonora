# Working on the extension

Everything in this folder stays out of the Raycast Store: `npm run publish` skips `.github`, and sends the rest.

## Run it from source

You need macOS or Windows with [Sonora](https://sonorahq.org), Raycast 2 and [Node.js](https://nodejs.org) 22.22.2 or newer.

```bash
git clone https://github.com/harmeepatel/raycast-sonora.git
cd raycast-sonora
npm install && npm run dev
```

When the commands appear in Raycast, press `Ctrl+C`. They stay installed.

> [!WARNING]
> Always install with `npm run dev`. `npm run build` replaces the installed files too, but Raycast doesn't find out. After a change to `package.json`, such as another `author`, it can then refuse to let one command start another, and the texts next to them stay old.

## Test it

```bash
npm install --prefix .github/scripts
npm test --prefix .github/scripts
```

This checks that a song is never added twice to a playlist, that quick presses all count, and what you see when something fails. It uses a made-up Sonora, so your playlists stay as they are. It only runs on a Mac.

## Performance

Most commands answer in about **10 ms**, and every list is ready in about **20 ms**. They talk straight to the running app, which takes 0.3 ms per request instead of 14 ms through Sonora's command line.

<details>
<summary><b>All the numbers, and how to measure them yourself</b></summary>

| Command                                                  | Typical  | Slowest |
| -------------------------------------------------------- | -------- | ------- |
| Now Playing                                              | 8 ms     | 9 ms    |
| Play / Pause, Like, Shuffle, Repeat, Mute, Volume        | 9 ms     | 12 ms   |
| Search Music, until you can type                         | 9 ms     | 10 ms   |
| Next Song, Previous Song                                 | 10 ms    | 12 ms   |
| Remove from a playlist of 214 songs                      | 12 ms    | 13 ms   |
| Create Playlist                                          | 13 ms    | 13 ms   |
| Switch Music Service, Open Playlist                      | 14–15 ms | 16 ms   |
| Add to Default Playlist, with 214 songs in it            | 16 ms    | 95 ms   |
| Queue, with 117 songs                                    | 19 ms    | 22 ms   |
| Set Default Playlist, Add to Playlist, with 47 playlists | 20–21 ms | 23 ms   |

**How:** 30 runs of each command, each in a new process with Raycast's own Node.js. The clock runs from loading the command's code until it shows its message or its finished list. Typical is the median. Measured on an Intel Core i9-9880H MacBook Pro with macOS 15.8.3 and Sonora 0.55.2.

**Not included:** Raycast opening the command and drawing its window, Sonora or your music service carrying out a change, and anything that waits for the internet, such as search results and Copy Song Link.

**Try it (on a Mac):** play a song in Sonora (you can pause it), then run this in the project's folder. It takes about a minute, and only reads from Sonora, so your music, queue and playlists stay as they are.

```bash
npm run benchmark --prefix .github/scripts
```

Add `-- 50 "My Playlist"` for 50 runs, using a playlist of yours for the add and remove commands. The code is in [scripts](scripts).

</details>
