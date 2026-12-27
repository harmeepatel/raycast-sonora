import { launchCommand, LaunchType, LocalStorage } from "@raycast/api";

const KEY = "quick-add-playlist";

/** The id of the default playlist, which "Add Current Song to Default Playlist" uses. */
export const getDefaultId = () => LocalStorage.getItem<string>(KEY);

export async function setDefaultId(id: string) {
  await LocalStorage.setItem(KEY, id);
  // Updates the name shown next to that command. It fails if the command is disabled.
  await launchCommand({ name: "quick-add", type: LaunchType.Background }).catch(() => {});
}
