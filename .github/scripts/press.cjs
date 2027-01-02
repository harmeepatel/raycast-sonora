/* Runs a command once, in a process of its own, as Raycast would. Started by test.mjs, which makes up Sonora. */
/* eslint-disable @typescript-eslint/no-require-imports -- it replaces modules as they load, which needs require. */
const { createHash } = require("node:crypto");
const Module = require("node:module");
const { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const path = require("node:path");

const [, , build, name, playlistId, supportPath, title] = process.argv;
/** Set to print what it does. Starting any of these other commands then fails. */
const refused = process.env.REFUSED?.split(",");
/** Set to have Raycast start other commands without ever saying so, as it can when one is pressed several times. */
const isUnanswered = Boolean(process.env.UNANSWERED);
/** Each kept in a file of its own, for the next run. Any other key that's asked for gives the default playlist. */
const folder = path.join(supportPath, "storage");
const fileOf = (key) => path.join(folder, createHash("sha256").update(key).digest("hex"));
const LocalStorage = {
  getItem: async () => playlistId,
  setItem: async (key, value) => {
    if (process.env.NO_STORAGE) throw new Error("No storage");
    mkdirSync(folder, { recursive: true });
    writeFileSync(fileOf(key), JSON.stringify([key, value]));
  },
  removeItem: async (key) => rmSync(fileOf(key), { force: true }),
  allItems: async () => {
    const items = [];
    for (const file of existsSync(folder) ? readdirSync(folder) : []) {
      try {
        items.push(JSON.parse(readFileSync(path.join(folder, file), "utf8")));
      } catch {
        // Another run is just writing or removing it.
      }
    }
    return Object.fromEntries(items);
  },
};
const names = new Proxy({}, { get: (_, key) => key });
const raycast = {
  LaunchType: { UserInitiated: "userInitiated", Background: "background" },
  PopToRootType: names,
  Toast: { Style: names },
  LocalStorage,
  Clipboard: { copy: async (text) => console.log(`copies ${text}`) },
  environment: { launchType: process.env.LAUNCH_TYPE ?? "userInitiated", commandName: name, supportPath },
  // Nothing is there, so the real Sonora is never reached.
  getPreferenceValues: () => ({ sonoraApp: path.join(supportPath, "Sonora.app") }),
  updateCommandMetadata: async ({ subtitle }) => refused && console.log(`shows ${subtitle}`),
  showHUD: async (message) => console.log(message),
  launchCommand: async (other) => {
    if (!refused) return;
    if (refused.includes(other.name)) throw new Error(`No enabled command '${other.name}' found`);
    console.log(`starts ${other.name}`);
    // The timer keeps this process running, as Raycast's does.
    if (isUnanswered) await new Promise(() => setInterval(() => {}, 1000));
  },
};

const utils = { showFailureToast: async (_, { title }) => console.log(title) };
const MODULES = { "@raycast/api": raycast, "@raycast/utils": utils };

// Waits for Sonora this long instead of 15 seconds, so a test of that is quick.
if (process.env.PATIENCE) {
  const { Socket } = require("node:net");
  const { setTimeout } = Socket.prototype;
  Socket.prototype.setTimeout = function (_, ...rest) {
    return setTimeout.call(this, Number(process.env.PATIENCE), ...rest);
  };
}

const load = Module._load;
Module._load = (id, ...rest) => MODULES[id] ?? load(id, ...rest);
const command = require(path.join(build, `${name}.js`)).default({ arguments: { name: title } });
if (isUnanswered) command.then(() => process.exit());
