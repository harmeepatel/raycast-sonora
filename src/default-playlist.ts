import { LocalStorage } from "@raycast/api";

const KEY = "quick-add-playlist";

/** The id of the default playlist, picked from "Add Current Song to Playlist". */
export const getDefaultId = () => LocalStorage.getItem<string>(KEY);
export const setDefaultId = (id: string) => LocalStorage.setItem(KEY, id);
