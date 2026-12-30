import { ask, Current, Queue, QUEUE_LIMIT, songName } from "./sonora";

/** The name of the song a skip would play. */
async function targetName(direction: "next" | "previous", queue: Queue) {
  const target = direction === "next" ? (queue.upcoming[0] ?? (await startOver(queue))) : queue.previous.at(-1);
  return target && songName(target);
}

/** The song that follows the last one when the whole queue repeats. */
async function startOver({ previous, current }: Queue) {
  // Sonora only lists the latest songs played, so with that many the first one may be missing.
  if (!current?.uid || previous.length >= QUEUE_LIMIT) return undefined;
  const repeat = await ask<Current["repeat"]>("repeat");
  // Shuffled too: that only reorders the songs after the first.
  return repeat === "all" ? (previous[0] ?? current) : undefined;
}

const onOrOff = (on: boolean) => (on ? "On" : "Off");

/**
 * What these commands show next to their names. Now Playing uses the same ones to find which are out of date: if the two
 * ever differed, it would start that command every time.
 */
export const TEXTS = {
  "next-track": async () => targetName("next", await ask<Queue>("queue")),
  "previous-track": async () => targetName("previous", await ask<Queue>("queue")),
  "toggle-like": async () => {
    const liked = (await ask<Current | null>("current"))?.liked;
    // Without a song, or with one that can't be liked, there's nothing to show.
    return typeof liked === "boolean" ? (liked ? "Liked" : "Not Liked") : undefined;
  },
  "toggle-shuffle": async () => onOrOff(await ask<boolean>("shuffle")),
  "toggle-mute": async () => onOrOff(await ask<boolean>("mute")),
  volume: async () => `${await ask<number>("volume")}%`,
};
