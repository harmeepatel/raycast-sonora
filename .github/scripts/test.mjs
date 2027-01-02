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
let count = 0;

/** A made-up Sonora with one playlist. */
async function sonora(t, { length = 0, provider = "apple", isOpen = true } = {}) {
  const home = join(folder, String(++count));
  const support = join(home, "support");
  mkdirSync(support, { recursive: true });
  const socketPath = join(home, "sonora.sock");
  const it = {
    songs: Array.from({ length }, (_, index) => song(`old${index}`)),
    current: song("new"),
    id: PLAYLIST,
    name: "Test",
    /**
     * What happens to the next change: "accept", "fail" though the service may have made it, "refuse", "busy", which
     * Sonora says before it tries, or "lose" its answer.
     */
    mood: "accept",
    /** What Sonora lists as the playlist's songs, when that isn't up to date. */
    listed: undefined,
    /** Gets each request first, and returns true once it has dealt with it. */
    intercept: undefined,
    /** Whether it's a version from before 1.0.0. */
    isOld: false,
    /** What was played. */
    played: undefined,
    /** How many playlists were created. */
    created: 0,
    editable: true,
    settings: { mute: false, shuffle: false, like: false, repeat: "off", play: true, volume: 50 },
    queue: { previous: [], current: null, upcoming: [] },
    /** How long a setting takes to be read, so presses at the same time all read it before any changes it. */
    readsIn: 0,
    support,
    /** Lets time pass, by making everything that's saved older. */
    wait(time) {
      try {
        for (const file of readdirSync(join(support, "recent"))) {
          const path = join(support, "recent", file);
          const at = (statSync(path).mtimeMs - time) / SECOND;
          utimesSync(path, at, at);
        }
      } catch {
        // Nothing was remembered.
      }
    },
    async press(name = "quick-add", title = "", env = {}) {
      const args = [join(import.meta.dirname, "press.cjs"), build, name, it.id, support, title];
      const { stdout } = await run(process.execPath, args, {
        env: { ...process.env, HOME: home, TMPDIR: home, ...env },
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
    /** Puts a command line in Sonora's place, and gives a function that says what it was asked. */
    commandLine() {
      const app = join(support, "Sonora.app", "Contents", "MacOS");
      const asked = join(home, "asked");
      mkdirSync(app, { recursive: true });
      writeFileSync(join(app, "sonora"), `#!/bin/sh\necho "$*" >> '${asked}'\n`, { mode: 0o755 });
      return () => (existsSync(asked) ? readFileSync(asked, "utf8").trim().split("\n") : []);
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
          current: {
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
        value: { playlists: [{ id: it.id, name: it.name, owned: true, ...(!it.isOld && { editable: it.editable }) }] },
      };
    if (body.playlists.tracks) return { value: { tracks: it.listed ?? it.songs } };
    if (body.playlists.play) {
      it.played = body.playlists.play.id;
      return "done";
    }
    if (it.mood === "busy") return { failed: "busy" };
    const failed = { failed: "playlist-update-failed" };
    if (it.mood === "refuse") return failed;
    const { "add-tracks": add, "remove-tracks": remove, create } = body.playlists;
    if (remove) it.songs = it.songs.filter(({ id }) => !remove.tracks.includes(id));
    if (create) {
      it.created++;
      it.id = "p.created";
      it.songs = [];
    }
    const added = (add ?? create)?.tracks ?? [];
    it.songs.push(...added.map((id) => library[id]));
    // The service may have made the change anyway, such as when the connection drops before its answer.
    if (it.mood === "fail") return failed;
    return it.mood === "lose" ? undefined : "done";
  };
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.on("data", async (line) => {
      const asked = JSON.parse(line).body;
      if (await it.intercept?.(asked, socket)) return;
      const body = await answer(asked);
      if (body) socket.write(`${JSON.stringify({ body })}\n`);
      else socket.destroy();
    });
  });
  it.open = () => new Promise((resolve) => server.listen(socketPath, resolve));
  if (isOpen) await it.open();
  t.after(() => {
    server.close();
  });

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
  for (const [name, gap] of Object.entries(GAPS)) {
    test(`pressed again after ${name}`, async (t) => {
      const it = await sonora(t, { length: 3 });
      assert.match(await it.press(), /^Adding/);
      for (let again = 0; again < 3; again++) {
        it.wait(gap);
        assert.match(await it.press(), /is already in/);
      }
      assert.equal(it.copies(), 1);
    });
  }

  for (const length of [0, 1, 5_000]) {
    test(`a playlist of ${length} songs`, async (t) => {
      const it = await sonora(t, { length });
      assert.match(await it.press(), /^Adding/);
      it.wait(MINUTE);
      assert.match(await it.press(), /is already in/);
      assert.equal(it.songs.length, length + 1);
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

  test("plays a playlist, and says so when it's empty", async (t) => {
    const it = await sonora(t, { length: 1, provider: "jellyfin" });
    assert.equal((await it.view("open-playlist", "Play").next()).value, "Playing Test");
    assert.equal(it.played, PLAYLIST);
    it.songs = [];
    it.played = undefined;
    assert.match((await it.view("open-playlist", "Play").next()).value, /^toast: .* no songs .* Test/);
    assert.equal(it.played, undefined);
  });

  test("adds from a list once the service has it", async (t) => {
    const it = await sonora(t, { length: 3 });
    assert.match((await it.view("add-to-playlist", "Add Song").next()).value, /^Added/);
    assert.match((await it.view("add-to-playlist", "Add Song").next()).value, /is already in/);
    assert.equal(it.copies(), 1);
    it.play(song("next"));
    it.mood = "refuse";
    assert.match((await it.view("add-to-playlist", "Add Song").next()).value, /^toast: .*may not have been added/);
  });

  test("lists only playlists whose songs you can change", async (t) => {
    const it = await sonora(t);
    it.editable = false;
    it.commandLine();
    for (const name of ["add-to-playlist", "set-default-playlist"]) {
      assert.deepEqual((await it.view(name).next()).value.items, [], name);
    }
    assert.match(await it.press(), /You can't add songs to Test/);
    assert.match(await it.press("remove-from-playlist"), /You can't remove songs/);
  });

  test("asks for an update when Sonora is too old", async (t) => {
    const it = await sonora(t);
    it.isOld = true;
    for (const name of ["quick-add", "remove-from-playlist", "copy-link"]) {
      assert.match(await it.press(name), /^Update Sonora to version 1\.0\.0/, name);
    }
    assert.equal(it.copies(), 0);
  });

  test("copies the song's link, but never one to your own server", async (t) => {
    const link = "https://example.com/song";
    const it = await sonora(t);
    it.play(song("new", { link }));
    assert.equal(await it.press("copy-link"), `copies ${link}\nCopied link to Song new – One, Two`);
    it.play(song("new", { link: null }));
    assert.match(await it.press("copy-link"), /has no link/);
    const own = await sonora(t, { provider: "jellyfin" });
    own.play(song("new", { link }));
    assert.match(await own.press("copy-link"), /has no link/);
  });

  test("search: says why it failed, instead of that nothing was found", async (t) => {
    const it = await sonora(t);
    const { value } = await it.view("search").next();
    assert.equal(value.empty, "Sonora isn't installed there");
  });

  test("several songs one after another, then all of them again", async (t) => {
    const it = await sonora(t, { length: 3 });
    const songs = ["a", "b", "c", "d"].map((id) => song(id));
    for (const expected of [/^Adding/, /is already in/]) {
      for (const each of songs) {
        it.play(each);
        assert.match(await it.press(), expected);
        it.wait(40 * SECOND);
      }
    }
    assert.equal(it.songs.length, 7);
  });

  test("pressed 12 times at the same instant", async (t) => {
    const it = await sonora(t, { length: 3 });
    for (let round = 0; round < 3; round++) {
      const shown = await Promise.all(Array.from({ length: 12 }, () => it.press()));
      assert.equal(shown.filter((each) => each.startsWith("Adding")).length, 1);
      assert.equal(shown.filter((each) => /is already in|^Already adding/.test(each)).length, 11);
      assert.equal(it.copies(), 1);
      // Removed in Sonora.
      it.songs.pop();
      it.wait(MINUTE);
    }
  });

  test("the service takes a moment to list a song it accepted", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.listed = [...it.songs];
    assert.match(await it.press(), /^Adding/);
    it.wait(20 * SECOND);
    assert.match(await it.press(), /^Already adding/);
    assert.equal(it.copies(), 1);
  });

  test("pressed several times while the service fails to confirm", async (t) => {
    for (const mood of ["fail", "lose", "fail", "lose"]) {
      const it = await sonora(t, { length: 3 });
      it.mood = mood;
      it.listed = [...it.songs];
      // The first press fails after the second has looked at the playlist, and before it goes on.
      let looked = 0;
      it.intercept = async ({ playlists }) => {
        if (playlists?.tracks && ++looked > 1) await sleep(400);
      };
      await Promise.all(Array.from({ length: 4 }, () => it.press()));
      assert.equal(it.copies(), 1, mood);
    }
  });

  test("an add that couldn't be remembered isn't sent, and can be tried right away", async (t) => {
    const it = await sonora(t, { length: 3 });
    assert.match(await it.press("quick-add", "", { NO_STORAGE: "1" }), /No storage/);
    assert.equal(it.copies(), 0);
    assert.match(await it.press(), /^Adding/);
  });

  test("an add that was cut off before it was sent doesn't count as added", async (t) => {
    const it = await sonora(t, { length: 3 });
    mkdirSync(join(it.support, "recent"));
    writeFileSync(join(it.support, "recent", Buffer.from(`add ${PLAYLIST} new`).toString("hex")), "");
    assert.match(await it.press(), /^Already adding/);
    it.wait(MINUTE);
    assert.match(await it.press(), /^Adding/);
  });

  for (const line of ["hello", "{}", '{"body":null}', '{"body":{"value":{}}}', ""]) {
    test(`an answer that makes no sense is never shown: ${line}`, async (t) => {
      const it = await sonora(t);
      it.intercept = (_, socket) => socket.write(`${line}\n`);
      assert.equal(await it.press("toggle-mute"), "Sonora isn't installed there", "its command line is asked instead");
      it.commandLine();
      for (const name of ["toggle-mute", "next-track"]) {
        assert.match(await it.press(name), /^Sonora's answer made no sense/, name);
      }
    });
  }

  test("when Sonora hangs, it's only asked once", async (t) => {
    const it = await sonora(t);
    it.intercept = () => true;
    const asked = it.commandLine();
    assert.equal(await it.press("toggle-mute", "", { PATIENCE: "300" }), "Sonora took too long to answer");
    assert.deepEqual(asked(), []);
  });

  test("the same recording from another album", async (t) => {
    const it = await sonora(t, { length: 3 });
    await it.press();
    it.play(song("other", { title: "SONG new", album: "Best Of", duration: 170 }));
    assert.match(await it.press(), /is already in/);
    for (const [id, more] of Object.entries({
      remix: { title: "Song new (Remix)" },
      cover: { title: "Song new", artists: ["Three"] },
      live: { title: "Song new", duration: 240 },
    })) {
      it.play(song(id, more));
      assert.match(await it.press(), /^Adding/, id);
    }
  });

  test("the service takes minutes to list a song it accepted", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.listed = [...it.songs];
    assert.match(await it.press(), /^Adding/);
    for (const gap of [31 * SECOND, HOUR]) {
      it.wait(gap);
      assert.match(await it.press(), /may already be in/);
    }
    assert.equal(it.copies(), 1);
    // Once it's listed, that's settled: removed in Sonora, it can be added without asking.
    it.listed = undefined;
    assert.match(await it.press(), /is already in/);
    it.songs.pop();
    it.wait(MINUTE);
    assert.match(await it.press(), /^Adding/);
  });

  test("a song that was added and removed in Sonora is added again without asking", async (t) => {
    const it = await sonora(t, { length: 3 });
    assert.match(await it.press(), /^Adding/);
    it.songs.pop();
    it.wait(MINUTE);
    assert.match(await it.press(), /^Adding/);
    assert.equal(it.copies(), 1);
  });

  test("the same recording from another album, when the first may have been added", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.listed = [...it.songs];
    it.mood = "fail";
    assert.match(await it.press(), /may not have been added/);
    it.mood = "accept";
    it.play(song("other", { title: "SONG new", album: "Best Of" }));
    assert.match(await it.press(), /may already be in/);
    it.play(song("next"));
    assert.match(await it.press(), /^Adding/, "other songs don't ask");
    assert.equal(it.songs.length, 5);
  });

  test("a removal that ends while the song is being added again", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.songs.push(it.current);
    const [removing, adding] = [Promise.withResolvers(), Promise.withResolvers()];
    const [removed, answered] = [Promise.withResolvers(), Promise.withResolvers()];
    it.intercept = async ({ playlists }, socket) => {
      if (playlists?.["remove-tracks"]) {
        it.songs.pop();
        removing.resolve();
        await removed.promise;
        socket.write('{"body":"done"}\n');
        return true;
      }
      if (playlists?.["add-tracks"]) {
        adding.resolve();
        await answered.promise;
      }
    };
    const removal = it.press("remove-from-playlist");
    await removing.promise;
    const first = it.press();
    await adding.promise;
    removed.resolve();
    await removal;
    assert.match(await it.press(), /^Already adding/);
    answered.resolve();
    await first;
    assert.equal(it.copies(), 1);
  });

  test("the default playlist while Sonora lists only playlists on this computer", async (t) => {
    const it = await sonora(t);
    const mine = { id: "local-playlist:1", name: "Mine", owned: true, editable: true };
    it.intercept = ({ playlists }, socket) =>
      playlists === "list" && socket.write(`${JSON.stringify({ body: { value: { playlists: [mine] } } })}\n`);
    const did = await it.refresh("quick-add", [], "userInitiated");
    assert.match(did.join(), /^Sonora hasn't loaded your playlists/);
  });

  // A change that the service didn't confirm may have been made.

  test("a change that failed is never sent again by itself", async (t) => {
    for (const command of ["quick-add", "create-playlist"]) {
      const it = await sonora(t, { length: 3 });
      const asked = it.commandLine();
      it.mood = "fail";
      await it.press(command, "Fresh");
      assert.equal(it.copies(), 1);
      assert.deepEqual(asked(), [], command);
    }
  });

  for (const mood of ["fail", "lose"]) {
    test(`the service adds the song, but that isn't known: ${mood}`, async (t) => {
      const it = await sonora(t, { length: 3 });
      it.listed = [...it.songs];
      it.mood = mood;
      assert.match(await it.press(), /^Adding.*\n⚠️ .*may not have been added/);
      it.mood = "accept";
      for (const gap of [0, HOUR, 90 * DAY]) {
        it.wait(gap);
        assert.match(await it.press(), /may already be in/);
      }
      assert.equal(it.copies(), 1);
      // Sonora has read the playlist again, which settles it for good.
      it.listed = undefined;
      assert.match(await it.press(), /is already in/);
      it.songs.pop();
      it.wait(MINUTE);
      assert.match(await it.press(), /^Adding/);
    });
  }

  test("refused by the service, then added by a second run, and only once", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.mood = "refuse";
    assert.match(await it.press(), /may not have been added/);
    it.mood = "accept";
    assert.match(await it.press(), /may already be in/);
    // On a busy Mac, starting the next press alone can take the second that counts as right away.
    it.wait(-5 * SECOND);
    assert.match(await it.press(), /may already be in/, "right away doesn't count");
    it.wait(8 * SECOND);
    assert.match(await it.press(), /^Adding/);
    it.wait(HOUR);
    assert.match(await it.press(), /is already in/);
    assert.equal(it.copies(), 1);
  });

  test("Sonora itself turns the song down, so it can be tried right away", async (t) => {
    const it = await sonora(t, { length: 3 });
    it.mood = "busy";
    assert.match(await it.press(), /^Adding.*\n⚠️ Sonora isn't installed there$/, "its command line says why");
    it.mood = "accept";
    assert.equal((await it.press()).split("\n").length, 1);
    assert.equal(it.copies(), 1);
  });

  // Removing a song. Sonora removes every copy at once, so with more than one it takes a second run.

  test("removing a song that's in there once doesn't ask, also when it was just added", async (t) => {
    const it = await sonora(t, { length: 3 });
    await it.press();
    assert.match(await it.press("remove-from-playlist"), /^Removing/);
    assert.equal(it.copies(), 0);
    assert.match(await it.press(), /^Adding/, "and it can be added back");
    assert.equal(it.copies(), 1);
  });

  test("removing a song that's in there twice", async (t) => {
    const it = await sonora(t);
    it.songs = [it.current, song("old"), it.current];
    assert.match(await it.press("remove-from-playlist"), /2 times. Run again to remove/);
    assert.equal(it.copies(), 2, "nothing is removed yet");
    it.wait(3 * SECOND);
    assert.match(await it.press("remove-from-playlist"), /^Removing/);
    assert.equal(it.copies(), 0);
    assert.equal(it.songs.length, 1);
  });

  test("removing took too long to answer", async (t) => {
    const it = await sonora(t);
    it.songs = [it.current];
    it.mood = "lose";
    assert.match(await it.press("remove-from-playlist"), /Not removed/);
  });

  // Creating a playlist.

  test("creating a playlist, then adding the same song", async (t) => {
    const it = await sonora(t, { length: 3 });
    assert.match(await it.press("create-playlist", "Fresh"), /^Creating Fresh.*$/);
    it.name = "Fresh";
    assert.match(await it.press(), /is already in/);
    assert.equal(it.copies(), 1);
  });

  for (const mood of ["lose", "fail"]) {
    test(`creating a playlist that may have failed, then again: ${mood}`, async (t) => {
      const it = await sonora(t);
      it.mood = mood;
      assert.match(await it.press("create-playlist", "Fresh"), /⚠️ Fresh may be missing or empty/);
      it.mood = "accept";
      assert.match(await it.press("create-playlist", "Fresh"), /Already creating Fresh/);
      // By now it's in the list, if it was created.
      it.name = "Fresh";
      it.wait(MINUTE);
      assert.match(await it.press("create-playlist", "fresh"), /already have a playlist/);
      assert.equal(it.created, 1);
    });
  }

  test("creating a playlist that Sonora itself turns down, then again", async (t) => {
    const it = await sonora(t);
    it.mood = "busy";
    assert.match(await it.press("create-playlist", "Fresh"), /⚠️ Fresh wasn't created/);
    it.mood = "accept";
    assert.match(await it.press("create-playlist", "Fresh"), /^Creating Fresh.*$/);
    assert.equal(it.created, 1);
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
