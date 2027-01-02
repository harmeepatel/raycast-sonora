/* Opens a list, as Raycast would, and says what it shows without anything in it. Started by test.mjs. */
/* eslint-disable @typescript-eslint/no-require-imports -- it replaces modules as they load, which needs require. */
const { existsSync } = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const React = require("react");
const jsxRuntime = require("react/jsx-runtime");
const renderer = require("react-test-renderer");

globalThis.IS_REACT_ACT_ENVIRONMENT = false;
const [, , build, name, socket, supportPath] = process.argv;
const names = new Proxy({}, { get: (_, key) => key });
const nothing = () => null;
const inside = ({ children }) => children ?? null;

const List = ({ isLoading, children }) => React.createElement("list", { isLoading }, children);
List.EmptyView = ({ title, actions }) => React.createElement("empty", { title }, actions);
List.Item = Object.assign(({ title, actions }) => React.createElement("item", { title }, actions), {
  Detail: Object.assign(nothing, { Metadata: Object.assign(nothing, { Label: nothing }) }),
});
List.Section = inside;
List.Dropdown = Object.assign(nothing, { Item: nothing });
const Action = ({ title, onAction }) => React.createElement("action", { title, onAction });
Action.Style = names;
const raycast = {
  List,
  Action,
  ActionPanel: inside,
  Alert: { ActionStyle: names },
  Icon: names,
  Image: { Mask: names },
  Keyboard: { Shortcut: { Common: names } },
  LaunchType: names,
  PopToRootType: names,
  Toast: { Style: names },
  LocalStorage: {
    getItem: async () => undefined,
    setItem: async () => {},
    removeItem: async () => {},
    allItems: async () => ({}),
  },
  showToast: async () => {},
  showHUD: async (message) => console.log(JSON.stringify(message)),
  launchCommand: async () => {},
  environment: { supportPath },
  // Nothing is there, so the real Sonora is never reached.
  getPreferenceValues: () => ({ sonoraApp: path.join(supportPath, "Sonora.app") }),
};
const MODULES = {
  "@raycast/api": raycast,
  "@raycast/utils": { showFailureToast: async (_, { title }) => console.log(JSON.stringify(`toast: ${title}`)) },
  react: React,
  "react/jsx-runtime": jsxRuntime,
};
const load = Module._load;
Module._load = (id, ...rest) => MODULES[id] ?? load(id, ...rest);

const command = require(path.join(build, `${name}.js`)).default;
const view = renderer.create(React.createElement(command, { fallbackText: "a song" }));

/** What's in the list once it has loaded, as JSON, and is something else than `before`. */
async function loaded(before) {
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    // On a busy Mac, React may not have drawn anything yet.
    if (!view.toJSON()) continue;
    const [list] = view.root.findAllByType("list");
    if (!list || list.props.isLoading) continue;
    const titles = (type) => view.root.findAllByType(type).map(({ props }) => props.title);
    const now = JSON.stringify({ empty: titles("empty")[0], actions: titles("action"), items: titles("item") });
    if (now !== before) return now;
  }
}

(async () => {
  // Presses this on the first item, and says what that shows.
  const press = process.env.PRESS;
  if (press) {
    await loaded();
    const action = view.root.findAllByType("action").find(({ props }) => props.title === press);
    await action.props.onAction();
    process.exit(0);
  }
  const failed = await loaded();
  console.log(failed);
  // Until the test opens its made-up Sonora.
  while (!existsSync(socket)) await new Promise((resolve) => setTimeout(resolve, 20));
  view.root
    .findAllByType("action")
    .find(({ props }) => props.title === "Try Again")
    .props.onAction();
  console.log(await loaded(failed));
  process.exit(0);
})();
