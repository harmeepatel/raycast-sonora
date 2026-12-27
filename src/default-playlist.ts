import { LocalStorage } from "@raycast/api";

const KEY = "quick-add-playlist";

/** The id of the default playlist, which "Add Current Song to Default Playlist" uses. */
export const getDefaultId = () => LocalStorage.getItem<string>(KEY);
export const setDefaultId = (id: string) => LocalStorage.setItem(KEY, id);
