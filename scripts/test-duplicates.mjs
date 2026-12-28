/**
 * Checks that a song is never added twice to a playlist: npm test
 * It runs the built commands against a made-up Sonora, so your own is never reached.
 */
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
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
import { DatabaseSync } from "node:sqlite";
import { after, suite, test } from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = join(import.meta.dirname, "..");
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// A short path, since a socket's can't be long.
const folder = realpathSync(mkdtempSync("/tmp/sonora-test-"));
const build = join(folder, "build");
execFileSync("npx", ["ray", "build", "-o", build], { cwd: root, stdio: "ignore" });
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
async function sonora(t, { length = 0, provider = "apple", isSaved = true } = {}) {
  const home = join(folder, String(++count));
  const data = join(home, "Library", "Caches", "sonora");
  const support = join(home, "support");
  mkdirSync(data, { recursive: true });
  mkdirSync(support);
  const log = join(data, "sonora.log");
  const cache = new DatabaseSync(join(data, "cache.sqlite"));
  cache.exec("PRAGMA journal_mode = WAL");
  cache.exec("CREATE TABLE snapshots (key TEXT PRIMARY KEY, value TEXT NOT NULL, saved_at INTEGER NOT NULL)");

  const stamp = () => `[${new Date().toISOString().slice(0, 19)}Z DEBUG apple::client]`;
  const it = {
    songs: Array.from({ length }, (_, index) => song(`old${index}`)),
    current: song("new"),
    id: PLAYLIST,
    name: "Test",
    /** What happens to the next songs that are added: "accept", "refuse", "silent" or "lose". */
    mood: "accept",
    cache,
    log,
    support,
    /** Its page is opened. `from` is how long ago that began. */
    read(from = 0, songs = it.songs) {
      const value = { stamp: {}, playlist: { id: it.id, collaborative: false }, tracks: songs.map(saved) };
      cache
        .prepare("INSERT OR REPLACE INTO snapshots VALUES (?, ?, ?)")
        .run(`${provider}/playlist-pages/${it.id}`, JSON.stringify(value), Date.now() - from);
    },
    add(added) {
      it.songs.push(added);
      if (provider !== "apple") return;
      writeFileSync(log, `${stamp()} apple: POST /me/library/playlists/${it.id}/tracks answered 204 No Content\n`, {
        flag: "a",
      });
    },
    /** Lets time pass, by making everything that's saved older. */
    wait(time) {
      cache.prepare("UPDATE snapshots SET saved_at = saved_at - ?").run(time);
      const lines = readFileSync(log, "utf8").replace(
        /^\[(\S+)/gm,
        (_, at) => `[${new Date(Date.parse(at) - time).toISOString().slice(0, 19)}Z`,
      );
      writeFileSync(log, lines);
      const memory = new DatabaseSync(join(support, "added.sqlite"));
      try {
        memory.prepare("UPDATE added SET at = at - ?").run(time);
      } catch {
        // Nothing was added yet.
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
      const { stdout } = await run(process.execPath, args, { env: { ...process.env, HOME: home, TMPDIR: home } });
      return stdout.trim();
    },
    copies: (id = it.current.id) => it.songs.filter((each) => each.id === id).length,
  };

  const library = { new: it.current };
  it.play = (next) => {
    it.current = next;
    library[next.id] = next;
  };
  const answer = (body) => {
    if (body.playback === "current-track") {
      return {
        value: { track: { state: "playing", track: it.current, provider, origin: { kind: "playlist", id: it.id } } },
      };
    }
    if (body.provider) return { value: { provider } };
    if (body.playlists === "list") return { value: { playlists: [{ id: it.id, name: it.name, owned: true }] } };
    const { "add-tracks": add, "remove-tracks": remove, create } = body.playlists;
    if (remove) it.songs = it.songs.filter(({ id }) => !remove.tracks.includes(id));
    if (create) {
      it.id = "p.created";
      it.songs = create.tracks.map((id) => library[id]);
    }
    if (add && it.mood === "refuse") {
      writeFileSync(log, `${stamp()} library: cannot add track to playlist: no\n`, { flag: "a" });
    } else if (add && it.mood !== "silent") {
      add.tracks.forEach((id) => it.add(library[id]));
    }
    return it.mood === "lose" ? undefined : "done";
  };
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.on("data", (line) => {
      const body = answer(JSON.parse(line).body);
      if (body) socket.write(`${JSON.stringify({ body })}\n`);
      else socket.destroy();
    });
  });
  await new Promise((resolve) => server.listen(join(home, "sonora.sock"), resolve));
  t.after(() => {
    server.close();
    cache.close();
  });

  writeFileSync(log, `${stamp()} logging: started\n`);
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
suite("a song is never added twice", { concurrency: 6 }, () => {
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
    assert.match(await it.press(), /may already be in/, "right away doesn't count");
    it.wait(3 * SECOND);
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
});
