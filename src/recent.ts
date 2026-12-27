import { environment } from "@raycast/api";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** How long, in milliseconds, an action is remembered. Sonora takes up to 7 seconds to show a change. */
const REMEMBER_FOR = 30_000;

const folder = () => join(environment.supportPath, "recent");

/** The file that stands for an action. */
async function fileFor(action: string) {
  const name = Buffer.from(action).toString("hex");
  if (name.length <= 200) return join(folder(), name);
  // Too long for a file name. Loading this takes longer than the rest, so it's only done when needed.
  const { createHash } = await import("node:crypto");
  return join(folder(), createHash("sha256").update(action).digest("hex"));
}

async function forgetOld() {
  for (const file of await readdir(folder())) {
    const path = join(folder(), file);
    const { mtimeMs } = await stat(path);
    if (Date.now() - mtimeMs >= REMEMBER_FOR) await rm(path, { force: true });
  }
}

/**
 * Remembers an action for a while. False when it was already remembered, so pressing a hotkey twice doesn't do it twice.
 * Only one of two runs at the same time can create the file.
 */
export async function claim(action: string) {
  try {
    await mkdir(folder(), { recursive: true });
    // Another run may forget the same file first.
    await forgetOld().catch(() => {});
    await writeFile(await fileFor(action), "", { flag: "wx" });
    return true;
  } catch (error) {
    // Without a place to remember it, the action still goes ahead.
    return (error as NodeJS.ErrnoException).code !== "EEXIST";
  }
}

/** How long ago, in milliseconds, an action was remembered, if it was. */
async function ageOf(action: string) {
  return stat(await fileFor(action)).then(
    ({ mtimeMs }) => Date.now() - mtimeMs,
    () => undefined,
  );
}

export async function isRemembered(action: string) {
  const age = await ageOf(action);
  return age !== undefined && age < REMEMBER_FOR;
}

/**
 * For actions that need a second run to confirm. False the first time, and for one right after, which is an accidental
 * double press.
 */
export async function isConfirmed(action: string) {
  if ((await claim(action)) || ((await ageOf(action)) ?? 0) < 1_000) return false;
  await release(action);
  return true;
}

export async function release(action: string) {
  await rm(await fileFor(action), { force: true }).catch(() => {});
}
