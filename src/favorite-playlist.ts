import { LocalStorage } from "@raycast/api";

const KEY = "quick-add-playlist";

/** The id of the favorite playlist, picked from "Add Current Song to Playlist". */
export const getFavoriteId = () => LocalStorage.getItem<string>(KEY);
export const setFavoriteId = (id: string) => LocalStorage.setItem(KEY, id);
