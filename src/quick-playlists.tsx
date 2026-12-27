import {
  Action,
  environment,
  Icon,
  launchCommand,
  LaunchType,
  LocalStorage,
  showToast,
  Toast,
  updateCommandMetadata,
} from "@raycast/api";
import { useState } from "react";
import { addToPlaylist, currentSong, listPlaylists, perform, Playlist, showError, songName } from "./sonora";

/** Playlists with a command of their own, so each can have a hotkey. The first is the default playlist. */
const SLOTS = {
  1: { name: "Default Playlist", tag: "Default", key: "quick-add-playlist", command: "quick-add" },
  2: { name: "Playlist 2", tag: "2", key: "playlist-2", command: "add-to-playlist-2" },
  3: { name: "Playlist 3", tag: "3", key: "playlist-3", command: "add-to-playlist-3" },
  4: { name: "Playlist 4", tag: "4", key: "playlist-4", command: "add-to-playlist-4" },
};
export type Slot = keyof typeof SLOTS;
const ALL: Slot[] = [1, 2, 3, 4];

/** The playlist id in each slot that has one. */
export type Slots = Partial<Record<Slot, string>>;

export async function getSlots(): Promise<Slots> {
  const ids = await Promise.all(ALL.map((slot) => LocalStorage.getItem<string>(SLOTS[slot].key)));
  return Object.fromEntries(ALL.map((slot, index) => [slot, ids[index]]));
}

/** Puts a playlist in a slot, or empties the slot. */
export async function setSlot(slot: Slot, id: string | undefined) {
  const { key, command } = SLOTS[slot];
  await (id ? LocalStorage.setItem(key, id) : LocalStorage.removeItem(key));
  // Updates the name shown next to the command. It fails if that command is disabled.
  await launchCommand({ name: command, type: LaunchType.Background }).catch(() => {});
}

/** What a slot's command does: add the current song to the slot's playlist. */
export async function addToSlot(slot: Slot) {
  const id = await LocalStorage.getItem<string>(SLOTS[slot].key);
  if (environment.launchType === LaunchType.Background) {
    const playlists = id ? await listPlaylists().catch(() => []) : [];
    await updateCommandMetadata({ subtitle: playlists.find((each) => each.id === id)?.name ?? null });
    return;
  }
  if (!id) return pickOne();
  try {
    const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
    const playlist = playlists.find((each) => each.id === id);
    // Gone, or it belongs to another provider than the current one.
    if (!playlist) return pickOne();
    await perform(async () => {
      await addToPlaylist(playlist, song);
      return `Sent ${songName(song)} to ${playlist.name}`;
    });
    await updateCommandMetadata({ subtitle: playlist.name });
  } catch (error) {
    await showError(error);
  }
}

function pickOne() {
  return launchCommand({ name: "add-to-playlist", type: LaunchType.UserInitiated });
}

/** The slots as a view shows and changes them, starting from the ones it loaded. */
export function useSlots(loaded: Slots | undefined) {
  const [changed, setChanged] = useState<Slots>({});
  const slots: Slots = { ...loaded, ...changed };

  async function assign(slot: Slot, playlist: Playlist, on: boolean) {
    await setSlot(slot, on ? playlist.id : undefined);
    setChanged((before) => ({ ...before, [slot]: on ? playlist.id : undefined }));
    const { name } = SLOTS[slot];
    await showToast({
      style: Toast.Style.Success,
      title: on ? `${playlist.name} is now ${slot === 1 ? "your default playlist" : name}` : `${name} is no longer set`,
    });
  }

  return {
    tags: (playlist: Playlist) =>
      ALL.filter((slot) => slots[slot] === playlist.id).map((slot) => ({ tag: SLOTS[slot].tag })),
    /** One action per slot, to put the playlist there or take it out. */
    actions: (playlist: Playlist, which: Slot[] = ALL) =>
      which.map((slot) => {
        const isSet = slots[slot] === playlist.id;
        return (
          <Action
            key={slot}
            title={isSet ? `Unset as ${SLOTS[slot].name}` : `Set as ${SLOTS[slot].name}`}
            icon={isSet ? Icon.PinDisabled : Icon.Pin}
            onAction={() => assign(slot, playlist, !isSet)}
          />
        );
      }),
  };
}
