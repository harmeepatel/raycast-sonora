import { LocalStorage } from "@raycast/api";

const KEY = "quick-add-playlist";

/** The id of the playlist Quick Add uses, picked from "Add Current Song to Playlist". */
export const getQuickAddId = () => LocalStorage.getItem<string>(KEY);
export const setQuickAddId = (id: string) => LocalStorage.setItem(KEY, id);
