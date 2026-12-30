/**
 * Checks that a song is never added twice to a playlist, and what happens when Sonora or a service fails: npm test
 * It runs the built commands against a made-up Sonora, so your own is never reached. Only on a Mac: on Windows, Sonora
 * always listens at the same place, so there a made-up one can't take its place.
 */
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { after, suite, test } from "node:test";
import { promisify } from "node:util";

if (process.platform !== "darwin") {
  console.error("These tests only run on a Mac.");
  process.exit(1);
}

const run = promisify(execFile);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = join(import.meta.dirname, "../..");
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// A short path, since a socket's can't be long.
const folder = realpathSync(mkdtempSync("/tmp/sonora-test-"));
const build = join(folder, "build");
execFileSync("npx", ["ray", "build", "-o", build], {
  cwd: root,
  stdio: "ignore",
});
after(() => rmSync(folder, { recursive: true, force: true }));

const PLAYLIST = "p.test";
const song = (id, more) => ({
  id,
  title: `Song ${id}`,
  artists: ["One", "Two"],
  album: "Album",
  duration: 169,
  ...more,
});
/** What Sonora tells by whether a playlist changed. */
const version = (songs) => ({
  track_count: songs.length,
  modified_at: 1_798_000_000 + songs.length,
});
const tracksOf = (playlist) => `/me/library/playlists/${playlist}/tracks`;
const saved = ({ id, title, artists, duration }) => ({
  id,
  name: title,
  subtitle_len: 0,
  artists: artists.join(" & "),
  artist_refs: artists.map((name) => ({ name })),
  duration: { secs: duration, nanos: 500_000_000 },
});

let count = 0;

/** A made-up Sonora with one playlist. Like the real one, it only saves its copy when it reads the playlist. */
async function sonora(t, { length = 0, provider = "apple", isSaved = true, isOpen = true } = {}) {
  const home = join(folder, String(++count));
  const data = join(home, "Library", "Caches", "sonora");
  const support = join(home, "support");
  mkdirSync(data, { recursive: true });
  mkdirSync(support);
  const log = join(data, "sonora.log");
  const socketPath = join(home, "sonora.sock");
  const cache = new DatabaseSync(join(data, "cache.sqlite"));
  cache.exec("PRAGMA journal_mode = WAL");
  cache.exec("CREATE TABLE snapshots (key TEXT PRIMARY KEY, value TEXT NOT NULL, saved_at INTEGER NOT NULL)");

  const stamp = () => `[${new Date().toISOString().slice(0, 19)}Z DEBUG apple::client]`;
  const it = {
    songs: Array.from({ length }, (_, index) => song(`old${index}`)),
    current: song("new"),
    id: PLAYLIST,
    name: "Test",
    /**
     * What happens to the next change: "accept", "refuse", "silent", or "lose" its answer. Creating a playlist can also
     * "refuse the song".
     */
    mood: "accept",
    /** How many playlists were created. */
    created: 0,
    settings: { mute: false, shuffle: false, like: false, repeat: "off", play: true, volume: 50 },
    queue: { previous: [], current: null, upcoming: [] },
    /** How long a setting takes to be read, so presses at the same time all read it before any changes it. */
    readsIn: 0,
    cache,
    log,
    support,
    /** Its page is opened. `from` is how long ago that began. */
    read(from = 0, songs = it.songs) {
      const value = {
        stamp: version(songs),
        playlist: { id: it.id, collaborative: false },
        tracks: songs.map(saved),
      };
      cache
        .prepare("INSERT OR REPLACE INTO snapshots VALUES (?, ?, ?)")
        .run(`${provider}/playlist-pages/${it.id}`, JSON.stringify(value), Date.now() - from);
    },
    /** Looks which playlists changed, as it does when it starts. It would read those again, but that can fail. */
    check() {
      const rows = [
        { id: "p.other", ...version([]) },
        { id: it.id, ...version(it.songs) },
      ];
      cache
        .prepare("INSERT OR REPLACE INTO snapshots VALUES (?, ?, ?)")
        .run(`${provider}/playlists`, JSON.stringify({ shape: {}, total: 2, rows }), Math.floor(Date.now() / SECOND));
    },
    add(added) {
      it.songs.push(added);
      if (provider === "apple") it.write(`apple: POST ${tracksOf(it.id)} answered 204 No Content in 506 ms`);
    },
    write(line) {
      writeFileSync(log, `${stamp()} ${line}\n`, { flag: "a" });
    },
    /** Turns a song down, as Sonora words it. */
    refuse(id = it.id) {
      const why = provider === "apple" ? `apple music answered 403 Forbidden for POST ${tracksOf(id)}: no` : "no";
      it.write(`library: cannot add track to playlist: ${why}`);
    },
    /** Lets time pass, by making everything that's saved older. */
    wait(time) {
      const isThere = cache.prepare("SELECT 1 FROM sqlite_master WHERE name = 'snapshots'").get();
      if (isThere)
        cache
          .prepare("UPDATE snapshots SET saved_at = saved_at - iif(key LIKE '%/playlists', ?, ?)")
          .run(time / SECOND, time);
      for (const path of [log, `${log}.1`].filter((each) => existsSync(each))) {
        const lines = readFileSync(path, "utf8").replace(
          /^\[(\S+)/gm,
          (_, at) => `[${new Date(Date.parse(at) - time).toISOString().slice(0, 19)}Z`,
        );
        writeFileSync(path, lines);
      }
      const memory = new DatabaseSync(join(support, "added.sqlite"));
      for (const { name } of memory.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
        memory.prepare(`UPDATE ${name} SET at = at - ?`).run(time);
      }
      memory.close();
      try {
        for (const file of readdirSync(join(support, "recent"))) {
          const path = join(support, "recent", file);
          const at = (statSync(path).mtimeMs - time) / SECOND;
          utimesSync(path, at, at);
        }
      } catch {
        // Neither was this.
      }
    },
    async press(name = "quick-add", title = "") {
      const args = [join(import.meta.dirname, "press.cjs"), build, name, it.id, support, title];
      const { stdout } = await run(process.execPath, args, {
        env: { ...process.env, HOME: home, TMPDIR: home },
      });
      return stdout.trim();
    },
    /** Runs a command, in the background by default, and gives what it did. Starting those in `refused` fails. */
    async refresh(name, refused = [], launchType = "background") {
      const args = [join(import.meta.dirname, "press.cjs"), build, name, it.id, support];
      const { stdout } = await run(process.execPath, args, {
        env: { ...process.env, HOME: home, TMPDIR: home, REFUSED: refused.join(), LAUNCH_TYPE: launchType },
      });
      return stdout.trim().split("\n");
    },
    /** Runs a command while Raycast doesn't answer when it starts another. Fails if the command never ends. */
    async unanswered(name, launchType) {
      const args = [join(import.meta.dirname, "press.cjs"), build, name, it.id, support];
      const env = { ...process.env, HOME: home, TMPDIR: home, REFUSED: "", LAUNCH_TYPE: launchType, UNANSWERED: "1" };
      const { stdout } = await run(process.execPath, args, { env, timeout: 30_000 });
      return stdout.trim().split("\n");
    },
    /** Opens a list, and gives what it says each time it has loaded, or what pressing an action on its first item does. */
    async *view(name, press = "") {
      const args = [join(import.meta.dirname, "view.cjs"), build, name, socketPath, support];
      const child = spawn(process.execPath, args, {
        env: { ...process.env, HOME: home, TMPDIR: home, PRESS: press },
        stdio: ["ignore", "pipe", "inherit"],
      });
      t.after(() => child.kill());
      for await (const line of createInterface(child.stdout)) yield JSON.parse(line);
    },
    copies: (id = it.current.id) => it.songs.filter((each) => each.id === id).length,
  };

  const library = { new: it.current };
  it.play = (next) => {
    it.current = next;
    library[next.id] = next;
  };
  const answer = async (body) => {
    const { mute, shuffle, repeat, volume } = typeof body.playback === "object" ? body.playback : {};
    for (const [name, value] of Object.entries({
      mute,
      shuffle,
      repeat,
      volume,
      like: body.like,
    })) {
      if (value === undefined) continue;
      if (value === null) {
        const now = it.settings[name];
        await sleep(it.readsIn);
        return { value: { [name]: now } };
      }
      it.settings[name] = name === "repeat" ? value : value === "on";
      return "done";
    }
    if (body.playback === "play" || body.playback === "pause") {
      it.settings.play = body.playback === "play";
      return "done";
    }
    // Only the order of the songs matters where these are used, and the test sets that.
    if (body.playback === "next") return "done";
    if (body.playback === "current-track") {
      const state = it.settings.play ? "playing" : "paused";
      await sleep(it.readsIn);
      return {
        value: {
          track: {
            state,
            track: it.current,
            provider,
            origin: { kind: "playlist", id: it.id },
            volume: it.settings.volume,
            shuffle: it.settings.shuffle,
            liked: it.settings.like,
          },
        },
      };
    }
    if (body.provider) return { value: { provider } };
    if (body.queue) return { value: { queue: it.queue } };
    if (body.playlists === "list")
      return {
        value: { playlists: [{ id: it.id, name: it.name, owned: true }] },
      };
    const { "add-tracks": add, "remove-tracks": remove, create } = body.playlists;
    if (remove) it.songs = it.songs.filter(({ id }) => !remove.tracks.includes(id));
    if (create) {
      const why = (path) => (provider === "apple" ? `apple music answered 403 Forbidden for POST ${path}: no` : "no");
      if (it.mood === "refuse") {
        it.write(`library: cannot create playlist: ${why("/me/library/playlists")}`);
      } else {
        it.created++;
        it.id = "p.created";
        it.songs = [];
        if (provider === "apple") it.write("apple: POST /me/library/playlists answered 201 Created in 375 ms");
        if (it.mood === "refuse the song") it.write(`library: cannot create playlist: ${why(tracksOf(it.id))}`);
        else create.tracks.forEach((id) => it.add(library[id]));
      }
    }
    if (add && it.mood === "refuse") {
      it.refuse();
    } else if (add && it.mood !== "silent") {
      add.tracks.forEach((id) => it.add(library[id]));
    }
    return it.mood === "lose" ? undefined : "done";
  };
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.on("data", async (line) => {
      const body = await answer(JSON.parse(line).body);
      if (body) socket.write(`${JSON.stringify({ body })}\n`);
      else socket.destroy();
    });
  });
  it.open = () => new Promise((resolve) => server.listen(socketPath, resolve));
  if (isOpen) await it.open();
  t.after(() => {
    server.close();
    cache.close();
  });

  it.write("logging: sonora 0.55.2 started");
  if (isSaved) it.read();
  it.wait(HOUR);
  return it;
}

const GAPS = {
  "0 seconds": 0,
  "5 seconds": 5 * SECOND,
  "29 seconds": 29 * SECOND,
  "31 seconds": 31 * SECOND,
  "59 seconds": 59 * SECOND,
  "61 seconds": 61 * SECOND,
  "105 seconds": 105 * SECOND,
  "10 minutes": 10 * MINUTE,
  "a day": DAY,
  "90 days": 90 * DAY,
};

// Most of the time goes to waiting for an answer that never comes, so they run side by side.
suite("playlists and settings", { concurrency: 12 }, () => {
  for (const provider of ["apple", "spotify"]) {
    for (const [name, gap] of Object.entries(GAPS)) {
      test(`${provider}: pressed again after ${name}, without Sonora reading the playlist`, async (t) => {
        const it = await sonora(t, { provider, length: 3 });
        assert.match(await it.press(), /^Sent/);
        for (let again = 0; again < 3; again++) {
          it.wait(gap);
          assert.match(await it.press(), /is already in/);
        }
        assert.equal(it.copies(), 1);
      });
    }
  }

  for (const length of [0, 1, 99, 100, 101, 150, 1_000, 5_000]) {
    test(`a playlist of ${length} songs`, async (t) => {
      const it = await sonora(t, { length });
      assert.match(await it.press(), /^Sent/);
      it.wait(105 * SECOND);
      assert.match(await it.press(), /is already in/);
      it.read();
      it.wait(DAY);
      assert.match(await it.press(), /is already in/);
      assert.equal(it.copies(), 1);
    });
  }

  for (const [name, after] of Object.entries({
    "open-playlist": { items: ["Test"] },
    "set-default-playlist": { items: ["Test"] },
    "add-to-playlist": { items: ["Test"] },
    queue: { empty: "Nothing in the queue", items: [] },
  })) {
    test(`${name}: says why it couldn't load, then tries again`, async (t) => {
      const it = await sonora(t, { isOpen: false });
      const view = it.view(name);
      assert.deepEqual((await view.next()).value, {
        empty: "Sonora isn't installed there",
        actions: ["Set Sonora's Location", "Try Again"],
        items: [],
      });
      await it.open();
      const { empty, items } = (await view.next()).value;
      assert.deepEqual(items, after.items);
      if (after.empty) assert.equal(empty, after.empty);
    });
  }

  // Sonora says yes to playing any playlist, before it asks the service for its songs.
  for (const [what, provider, line, expected] of [
    [
      "an empty playlist",
      "apple",
      `GET ${tracksOf(PLAYLIST)} answered 404 Not Found in 423 ms`,
      /^toast: .* no songs .* Test/,
    ],
    ["a playlist", "apple", `GET ${tracksOf(PLAYLIST)} answered 200 OK in 371 ms`, /^Playing Test$/],
    [
      "a playlist while another is empty",
      "apple",
      `GET ${tracksOf("p.other")} answered 404 Not Found in 9 ms`,
      /^Playing Test$/,
    ],
    ["a playlist without an answer", "apple", "nothing to see", /^Playing Test$/],
    ["a playlist of a service that logs nothing", "spotify", "nothing to see", /^Playing Test$/],
  ]) {
    test(`plays ${what}`, async (t) => {
      const it = await sonora(t, { provider });
      // Playing a link goes through Sonora's command line.
      const app = join(it.support, "Sonora.app", "Contents", "MacOS");
      mkdirSync(app, { recursive: true });
      const says = `[2026-12-30T14:57:27Z DEBUG apple::client] apple: ${line}`;
      writeFileSync(join(app, "sonora"), `#!/bin/sh\n(sleep 0.4; echo '${says}' >> '${it.log}') >/dev/null 2>&1 &\n`, {
        mode: 0o755,
      });
      assert.match((await it.view("open-playlist", "Play").next()).value, expected);
    });
  }

  test("search: says why it failed, instead of that nothing was found", async (t) => {
    const it = await sonora(t);
    const { value } = await it.view("search").next();
    assert.equal(value.empty, "Sonora isn't installed there");
  });

  test("several songs one after another, then all of them again", async (t) => {
    const it = await sonora(t, { length: 3 });
    const songs = ["a", "b", "c", "d"].map((id) => song(id));
    for (const each of songs) {
      it.play(each);
      assert.match(await it.press(), /^Sent/);
      it.wait(40 * SECOND);
    }
    for (const each of songs) {
      it.play(each);
      assert.match(await it.press(), /is already in/);
    }
    assert.equal(it.songs.length, 7);
  });

  test("pressed 12 times at the same instant, also with an old add remembered", async (t) => {
    const it = await sonora(t, { length: 3 });
    for (let round = 0; round < 3; round++) {
      const shown = await Promise.all(Array.from({ length: 12 }, () => it.press()));
      assert.equal(shown.filter((each) => each.startsWith("Sent")).length, 1);
      assert.equal(it.copies(), 1);
      // Removed in Sonora, which reads the playlist again.
      it.songs = it.songs.filter(({ id }) => id !== "new");
      it.wait(10 * MINUTE);
      it.read();
      it.wait(MINUTE);
    }
  });

  test("a copy that was read as the song was added, and lacks it", async (t) => {
    const it = await sonora(t, { length: 3 });
    const before = [...it.songs];
    await it.press();
    it.wait(5 * SECOND);
    it.read(0, before);
    assert.match(await it.press(), /is already in/);
    it.wait(HOUR);
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
  });

  test("added again after it was removed in Sonora", async (t) => {
    const it = await sonora(t, { length: 3 });
    await it.press();
    it.wait(10 * MINUTE);
    it.songs.pop();
    it.read();
    it.wait(MINUTE);
    assert.match(await it.press(), /^Sent/);
    assert.equal(it.copies(), 1);
  });

  test("the same recording from another album", async (t) => {
    const it = await sonora(t, { length: 3 });
    await it.press();
    it.wait(105 * SECOND);
    it.play(song("other", { title: "SONG new", album: "Best Of", duration: 170 }));
    assert.match(await it.press(), /is already in/);
    it.play(song("remix", { title: "Song new (Remix)" }));
    assert.match(await it.press(), /^Sent/);
    assert.equal(it.songs.length, 5);
  });

  test("added from Sonora's own window", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.add(it.current);
    it.wait(105 * SECOND);
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
    // Its page is opened, so now it's certain.
    it.read();
    it.wait(MINUTE);
    assert.match(await it.press(), /is already in/);
    it.play(song("next"));
    assert.match(await it.press(), /^Sent/);
  });

  test("added from Sonora's own window, before it started a new log", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.add(it.current);
    writeFileSync(`${it.log}.1`, readFileSync(it.log));
    writeFileSync(it.log, "");
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
  });

  test("a second run confirms, and only once", async (t) => {
    const it = await sonora(t, { length: 3, isSaved: false });
    assert.match(await it.press(), /may already be in/);
    // On a busy Mac, starting the next press alone can take the second that counts as right away.
    it.wait(-5 * SECOND);
    assert.match(await it.press(), /may already be in/, "right away doesn't count");
    it.wait(8 * SECOND);
    assert.match(await it.press(), /^Sent/);
    it.wait(HOUR);
    assert.match(await it.press(), /is already in/);
    assert.equal(it.copies(), 1);
  });

  test("Sonora adds the song but its answer is lost", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.mood = "lose";
    assert.match(await it.press(), /closed before answering/);
    it.mood = "accept";
    assert.match(await it.press(), /may already be in/);
    it.wait(HOUR);
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
  });

  test("refused by the service, then tried again", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.mood = "refuse";
    assert.match(await it.press(), /wasn't added/);
    it.mood = "accept";
    assert.match(await it.press(), /^Sent/);
    assert.equal(it.copies(), 1);
  });

  test("no word from the service", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.mood = "silent";
    assert.match(await it.press(), /^Sent/);
    it.mood = "accept";
    it.wait(HOUR);
    assert.match(await it.press(), /may already be in/);
    it.wait(3 * SECOND);
    assert.match(await it.press(), /^Sent/);
    assert.equal(it.copies(), 1);
  });

  test("a saved copy that can't be read, or is in another format", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.songs.push(it.current);
    it.cache.exec(`UPDATE snapshots SET value = '{"rows":[]}'`);
    assert.match(await it.press(), /may already be in/);
    it.wait(HOUR);
    it.cache.exec("DROP TABLE snapshots");
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
  });

  test("nowhere to remember songs", async (t) => {
    const it = await sonora(t, { length: 3 });
    rmSync(join(it.support, "added.sqlite"));
    mkdirSync(join(it.support, "added.sqlite"));
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 0);
  });

  test("the song a new playlist was created with", async (t) => {
    const it = await sonora(t, { length: 3 });
    assert.match(await it.press("create-playlist", "Fresh"), /^Creating/);
    assert.equal(it.id, "p.created");
    it.name = "Fresh";
    it.wait(HOUR);
    assert.match(await it.press(), /is already in/);
    assert.equal(it.copies(), 1);
  });

  test("removed with the extension, then undone in Sonora", async (t) => {
    const it = await sonora(t, { length: 3 });
    await it.press();
    it.wait(2 * MINUTE);
    assert.match(await it.press("remove-from-playlist"), /^Removing/);
    it.songs.push(it.current);
    it.wait(HOUR);
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
  });

  // Removing a song. Sonora's saved copy keeps listing it until the playlist is read again.

  for (const [name, gap] of Object.entries({
    "2 seconds": 2 * SECOND,
    "5 minutes": 5 * MINUTE,
    "a day": DAY,
  })) {
    test(`removed with the extension, then added back after ${name}`, async (t) => {
      const it = await sonora(t);
      it.songs = [song("old"), it.current];
      it.read(HOUR);
      assert.match(await it.press("remove-from-playlist"), /^Removing/);
      assert.equal(it.copies(), 0);
      it.wait(gap);
      assert.match(await it.press(), /may already be in/);
      it.wait(3 * SECOND);
      assert.match(await it.press(), /^Sent/);
      it.wait(gap);
      assert.match(await it.press(), /is already in/);
      assert.equal(it.copies(), 1);
    });
  }

  test("removed, undone in Sonora, and only the old copy to go by", async (t) => {
    const it = await sonora(t);
    it.songs = [it.current];
    it.read(HOUR);
    await it.press("remove-from-playlist");
    it.songs = [it.current];
    it.wait(HOUR);
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
    it.read();
    assert.match(await it.press(), /is already in/);
  });

  test("removed, and Sonora has read the playlist since", async (t) => {
    const it = await sonora(t);
    it.songs = [it.current];
    it.read(HOUR);
    await it.press("remove-from-playlist");
    it.wait(10 * MINUTE);
    it.read();
    it.wait(MINUTE);
    assert.match(await it.press(), /^Sent/);
    assert.equal(it.copies(), 1);
  });

  test("removed one song: the others are still known, also the same one from another album", async (t) => {
    const it = await sonora(t);
    const other = song("other", { title: it.current.title, album: "Best Of" });
    it.songs = [it.current, song("old"), other];
    it.read(HOUR);
    await it.press("remove-from-playlist");
    it.wait(5 * MINUTE);
    assert.match(await it.press(), /is already in/, "the one from the other album is still there");
    it.play(song("old"));
    assert.match(await it.press(), /is already in/);
  });

  test("removing took too long to answer, so it may be gone", async (t) => {
    const it = await sonora(t);
    it.songs = [it.current];
    it.read(HOUR);
    it.mood = "lose";
    assert.match(await it.press("remove-from-playlist"), /Not removed/);
    it.mood = "accept";
    it.wait(5 * MINUTE);
    assert.match(await it.press(), /may already be in/);
  });

  // Sonora removes every copy of a song at once, so with more than one it takes a second run.

  test("removing a song that's in there once doesn't ask", async (t) => {
    for (const provider of ["apple", "spotify"]) {
      const it = await sonora(t, { length: 3, provider });
      it.songs.push(it.current);
      it.read(HOUR);
      assert.match(await it.press("remove-from-playlist"), /^Removing/);
      assert.equal(it.copies(), 0);
    }
  });

  test("removing a song that was just added doesn't ask", async (t) => {
    const it = await sonora(t, { length: 3 });
    await it.press();
    it.wait(2 * MINUTE);
    assert.match(await it.press("remove-from-playlist"), /^Removing/);
  });

  const TWICE = {
    "and the saved copy knows": (it) => it.read(HOUR),
    "the second from Sonora's own window": (it) => {
      it.read(HOUR);
      it.add(it.current);
    },
    "but Sonora has no saved copy": (it) => it.cache.exec("DELETE FROM snapshots"),
    "but the saved copy can't be read": (it) => it.cache.exec("DROP TABLE snapshots"),
    "but the saved copy has neither": (it) => it.read(HOUR, [song("old")]),
    "but the saved copy has one, and Sonora's log starts later": (it) => {
      it.read(DAY, [it.current]);
    },
  };
  for (const [name, prepare] of Object.entries(TWICE)) {
    test(`removing a song that's in there twice, ${name}`, async (t) => {
      const it = await sonora(t);
      it.songs = [it.current];
      if (!name.includes("own window")) it.songs.push(it.current);
      prepare(it);
      assert.match(await it.press("remove-from-playlist"), /Run again to remove/);
      assert.equal(it.copies(), 2, "nothing is removed yet");
      it.wait(3 * SECOND);
      assert.match(await it.press("remove-from-playlist"), /^Removing/);
      assert.equal(it.copies(), 0);
    });
  }

  test("removing a song that the extension added a second time, when told to", async (t) => {
    const it = await sonora(t);
    it.songs = [it.current];
    it.read(HOUR);
    await it.press("remove-from-playlist");
    it.songs = [it.current];
    it.wait(MINUTE);
    await it.press();
    it.wait(3 * SECOND);
    assert.match(await it.press(), /^Sent/);
    assert.equal(it.copies(), 2);
    it.wait(MINUTE);
    assert.match(await it.press("remove-from-playlist"), /Run again to remove/);
    assert.equal(it.copies(), 2);
  });

  // Sonora's log doesn't go back forever: it only keeps the last 5 runs.

  for (const [name, roll] of Object.entries({
    "both its logs were replaced": (it) => {
      writeFileSync(`${it.log}.1`, "");
      writeFileSync(it.log, "");
      it.write("ui: hello");
    },
    "it dropped its oldest runs": (it) => {
      writeFileSync(it.log, "");
      it.write("logging: sonora 0.55.2 started");
    },
    "its log is gone": (it) => rmSync(it.log),
  })) {
    test(`added from Sonora's own window, then ${name}`, async (t) => {
      const it = await sonora(t, { length: 3 });
      it.add(it.current);
      roll(it);
      assert.match(await it.press(), /may already be in/);
      assert.equal(it.copies(), 1);
      // Opening the playlist settles it, also for the next songs.
      it.write("ui: hello");
      it.wait(MINUTE);
      it.read();
      it.wait(MINUTE);
      assert.match(await it.press(), /is already in/);
      it.play(song("next"));
      assert.match(await it.press(), /^Sent/);
    });
  }

  test("Sonora's log starts too late, but it has checked that the playlist didn't change", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.wait(9 * DAY);
    writeFileSync(it.log, "");
    it.write("logging: sonora 0.55.2 started");
    it.check();
    assert.match(await it.press(), /^Sent/, "nothing was added in Sonora");
    it.play(song("next"));
    it.add(song("own"));
    assert.match(await it.press(), /may already be in/, "a song was added since");
  });

  test("Sonora's log starts too late, and it found that the playlist changed", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.wait(9 * DAY);
    it.add(it.current);
    writeFileSync(it.log, "");
    it.write("logging: sonora 0.55.2 started");
    it.check();
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
  });

  test("Sonora's log starts too late, also after its last check", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.check();
    it.wait(DAY);
    it.add(it.current);
    writeFileSync(it.log, "");
    it.write("logging: sonora 0.55.2 started");
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
  });

  // Sonora's log also tells about other songs, and not always which.

  test("another playlist's refusal isn't this song's", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.mood = "silent";
    const pressed = it.press();
    await sleep(1_500);
    it.refuse("p.other");
    it.write("library: cannot add track to playlist while another change is running");
    await sleep(500);
    it.add(it.current);
    it.refuse();
    assert.doesNotMatch(await pressed, /added to/, "accepted, and what comes after is about another song");
    it.wait(HOUR);
    assert.match(await it.press(), /is already in/);
    assert.equal(it.copies(), 1);
  });

  test("a refusal that doesn't say which song it's about", async (t) => {
    const it = await sonora(t, { length: 3, provider: "spotify" });
    const pressed = it.press();
    await sleep(1_500);
    it.refuse();
    assert.match(await pressed, /may not have been added/);
    it.wait(HOUR);
    assert.match(await it.press(), /may already be in/);
    assert.equal(it.copies(), 1);
  });

  test("Apple Music fails halfway, so the song may be in there", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.mood = "silent";
    const pressed = it.press();
    await sleep(1_500);
    it.write(`library: cannot add track to playlist: cannot reach apple music at ${tracksOf(it.id)}: timed out`);
    assert.match(await pressed, /may not have been added/);
    assert.match(await it.press(), /may already be in/);
  });

  test("refused just as Sonora starts a new log", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.mood = "silent";
    const pressed = it.press();
    await sleep(1_500);
    it.refuse();
    writeFileSync(`${it.log}.1`, readFileSync(it.log));
    writeFileSync(it.log, "");
    it.write("ui: hello");
    assert.match(await pressed, /wasn't added/);
  });

  test("a file that can't be added to a playlist on this computer can be tried again", async (t) => {
    const it = await sonora(t);
    it.id = "local-playlist:1";
    it.play(song("local:/a.mp3"));
    it.mood = "silent";
    const pressed = it.press();
    await sleep(1_500);
    it.write("library: cannot add track to playlist: disk full");
    assert.match(await pressed, /wasn't added/);
    it.mood = "accept";
    assert.match(await it.press(), /^Sent/);
  });

  test("a line of the log that isn't finished yet", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.mood = "silent";
    const pressed = it.press();
    await sleep(1_500);
    writeFileSync(it.log, `[2026-01-01T00:00:00Z WARN x] library: cannot add track to playlist: apple mu`, {
      flag: "a",
    });
    await sleep(500);
    const rest = `sic answered 403 Forbidden for POST ${tracksOf(it.id)}: no\n`;
    writeFileSync(it.log, rest, { flag: "a" });
    assert.match(await pressed, /wasn't added/);
  });

  // Creating a playlist.

  test("creating a playlist whose answer is lost, then again", async (t) => {
    const it = await sonora(t);
    it.mood = "lose";
    assert.match(await it.press("create-playlist", "Fresh"), /closed before answering/);
    it.mood = "accept";
    assert.match(await it.press("create-playlist", "Fresh"), /Already creating Fresh/);
    assert.equal(it.created, 1);
    // By now it's in the list, if it was created.
    it.name = "Fresh";
    it.wait(MINUTE);
    assert.match(await it.press("create-playlist", "fresh"), /already have a playlist/);
    assert.equal(it.created, 1);
  });

  test("creating a playlist that Apple Music turns down, then again", async (t) => {
    const it = await sonora(t);
    it.mood = "refuse";
    assert.match(await it.press("create-playlist", "Fresh"), /^Creating Fresh.*\n⚠️ Fresh wasn't created$/);
    it.mood = "accept";
    assert.match(await it.press("create-playlist", "Fresh"), /^Creating Fresh.*$/);
    assert.equal(it.created, 1);
  });

  test("creating a playlist that ends up without its song", async (t) => {
    const it = await sonora(t);
    it.mood = "refuse the song";
    assert.match(await it.press("create-playlist", "Fresh"), /⚠️ Fresh may be missing or empty/);
    it.mood = "accept";
    assert.match(await it.press("create-playlist", "Fresh"), /Already creating Fresh/);
    assert.equal(it.created, 1);
    it.name = "Fresh";
    it.cache.exec("DELETE FROM snapshots");
    it.wait(HOUR);
    assert.match(await it.press(), /may already be in/, "it isn't known to have the song");
  });

  test("creating a playlist that another service turns down", async (t) => {
    const it = await sonora(t, { provider: "spotify" });
    it.mood = "refuse";
    assert.match(await it.press("create-playlist", "Fresh"), /⚠️ Fresh may be missing or empty/);
  });

  // Settings, pressed again before the first press is done.

  for (const [command, setting, states] of [
    ["toggle-mute", "mute", [false, true]],
    ["toggle-shuffle", "shuffle", [false, true]],
    ["toggle-like", "like", [false, true]],
    ["cycle-repeat", "repeat", ["off", "all", "one"]],
    ["play-pause", "play", [true, false]],
  ]) {
    test(`${command}: every one of several quick presses counts`, async (t) => {
      const it = await sonora(t);
      it.readsIn = 150;
      for (const presses of [1, 2, 3, 4]) {
        it.settings[setting] = states[0];
        await Promise.all(Array.from({ length: presses }, () => it.press(command)));
        assert.equal(it.settings[setting], states[presses % states.length], `${presses} presses`);
      }
    });
  }

  test("a press that was cut off doesn't block the next ones", async (t) => {
    const it = await sonora(t);
    mkdirSync(join(it.support, "recent"));
    writeFileSync(join(it.support, "recent", Buffer.from("change mute").toString("hex")), "");
    const start = Date.now();
    assert.equal(await it.press("toggle-mute"), "Muted");
    assert.ok(Date.now() - start < 2_000, "it only waits a second");
    assert.equal(await it.press("toggle-mute"), "Unmuted");
  });

  test("after a press that was cut off, every one of several quick ones still counts", async (t) => {
    const it = await sonora(t);
    const recent = join(it.support, "recent");
    mkdirSync(recent);
    for (let round = 0; round < 5; round++) {
      const cutOff = join(recent, Buffer.from("change mute").toString("hex"));
      writeFileSync(cutOff, "");
      const before = Date.now() / SECOND - 5;
      utimesSync(cutOff, before, before);
      it.settings.mute = false;
      await Promise.all(Array.from({ length: 5 }, () => it.press("toggle-mute")));
      assert.equal(it.settings.mute, true);
    }
  });

  test("a setting's message says what it is now", async (t) => {
    const it = await sonora(t);
    assert.equal(await it.press("toggle-mute"), "Muted");
    assert.equal(await it.press("toggle-mute"), "Unmuted");
    assert.equal(await it.press("toggle-like"), "Liked");
    assert.equal(await it.press("toggle-shuffle"), "Shuffle on");
    assert.equal(await it.press("cycle-repeat"), "Repeat all");
    assert.equal(await it.press("cycle-repeat"), "Repeat one");
    assert.equal(await it.press("cycle-repeat"), "Repeat off");
  });

  // What the commands show next to their names. Now Playing starts the ones whose text is out of date.

  const SHOWING = ["next-track", "previous-track", "toggle-like", "toggle-shuffle", "toggle-mute", "volume"];
  const started = (did) => did.filter((each) => each.startsWith("starts ")).map((each) => each.slice(7));
  /** Now Playing's 30-second run, with the commands it starts. */
  const tick = async (it, refused) => {
    const names = started(await it.refresh("now-playing", refused));
    const shown = await Promise.all(names.map((name) => it.refresh(name)));
    return Object.fromEntries(names.map((name, index) => [name, shown[index].join()]));
  };
  const queued = (...ids) => ids.map((id) => ({ track: song(id), kind: "context", uid: id }));
  const playing = async (t) => {
    const it = await sonora(t);
    it.queue = { previous: queued("a"), current: queued("b")[0], upcoming: queued("c", "d") };
    return it;
  };

  test("a text that couldn't be updated is tried again until it is", async (t) => {
    const it = await playing(t);
    assert.deepEqual(await tick(it, SHOWING), {});
    assert.deepEqual(await tick(it, ["next-track"]), {
      "previous-track": "shows Song a – One, Two · Sonora",
      "toggle-like": "shows Not Liked · Sonora",
      "toggle-shuffle": "shows Off · Sonora",
      "toggle-mute": "shows Off · Sonora",
      volume: "shows 50% · Sonora",
    });
    assert.deepEqual(await tick(it), { "next-track": "shows Song c – One, Two · Sonora" });
    assert.deepEqual(await tick(it), {});
  });

  test("a command that starts but ends before its text is updated is started again", async (t) => {
    const it = await playing(t);
    await tick(it);
    it.settings.mute = true;
    assert.deepEqual(started(await it.refresh("now-playing")), ["toggle-mute"]);
    assert.deepEqual(await tick(it), { "toggle-mute": "shows On · Sonora" });
    assert.deepEqual(await tick(it), {});
  });

  test("five songs in a row: only the songs next to Next and Previous are updated, and each is right", async (t) => {
    const it = await playing(t);
    await tick(it);
    const ids = ["b", "c", "d", "e", "f", "g", "h"];
    for (let at = 1; at <= 5; at++) {
      it.queue = {
        previous: queued(...ids.slice(0, at)),
        current: queued(ids[at])[0],
        upcoming: queued(...ids.slice(at + 1)),
      };
      assert.deepEqual(await tick(it), {
        "next-track": `shows Song ${ids[at + 1]} – One, Two · Sonora`,
        "previous-track": `shows Song ${ids[at - 1]} – One, Two · Sonora`,
      });
      assert.deepEqual(await tick(it), {});
    }
  });

  test("a press updates its own text, so it isn't started again for that", async (t) => {
    const it = await playing(t);
    await tick(it);
    for (const [command, setting] of [
      ["toggle-mute", "mute"],
      ["toggle-shuffle", "shuffle"],
      ["toggle-like", "like"],
    ]) {
      await it.press(command);
      assert.equal(it.settings[setting], true);
      assert.deepEqual(await tick(it), {}, command);
    }
  });

  test("the texts are cleared once when Sonora is closed, and come back once", async (t) => {
    const it = await sonora(t, { isOpen: false });
    it.queue = { previous: [], current: queued("b")[0], upcoming: queued("c") };
    const cleared = Object.fromEntries(SHOWING.map((name) => [name, "shows null"]));
    assert.deepEqual(await tick(it), cleared);
    assert.deepEqual(await tick(it), {});
    await it.open();
    const back = await tick(it);
    assert.equal(back["next-track"], "shows Song c – One, Two · Sonora");
    assert.equal(back.volume, "shows 50% · Sonora");
    assert.deepEqual(await tick(it), {});
  });

  test("a skip starts each command only once, also with Now Playing turned off", async (t) => {
    const it = await playing(t);
    assert.deepEqual(started(await it.refresh("next-track", [], "userInitiated")), ["now-playing"]);
    assert.deepEqual(started(await it.refresh("next-track", ["now-playing"], "userInitiated")), [
      "previous-track",
      "toggle-like",
    ]);
  });

  // Raycast ignores every background start of a command whose last run never ended, so its text would stay as it is.
  for (const [name, launchType, others] of [
    ["next-track", "userInitiated", ["now-playing"]],
    ["toggle-mute", "userInitiated", ["volume"]],
    ["volume", "userInitiated", ["toggle-mute"]],
    ["now-playing", "background", SHOWING],
  ]) {
    test(`${name} ends when Raycast doesn't answer`, async (t) => {
      const it = await playing(t);
      assert.deepEqual(started(await it.unanswered(name, launchType)).sort(), [...others].sort());
    });
  }

  test("a background run never changes anything", async (t) => {
    const it = await playing(t);
    const before = JSON.stringify([it.settings, it.queue, it.songs]);
    for (const name of [...SHOWING, "now-playing", "quick-add"]) await it.refresh(name);
    assert.equal(JSON.stringify([it.settings, it.queue, it.songs]), before);
  });
});
