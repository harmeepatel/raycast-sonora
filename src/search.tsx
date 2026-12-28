import { Action, ActionPanel, Icon, LaunchProps, List, popToRoot, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { clock, Hit, openInSonora, performFromList, refreshSongs, search, send, showError } from "./sonora";
import { stopWatching, whenClosed } from "./when-closed";

const ICON = { song: Icon.Music, album: Icon.Cd, artist: Icon.Person, playlist: Icon.List };
const LABEL = { song: "Song", album: "Album", artist: "Artist", playlist: "Playlist" };

export default function Search({ fallbackText }: LaunchProps) {
  const [query, setQuery] = useState(fallbackText ?? "");
  const [kind, setKind] = useState("all");
  const { hits, isLoading } = useSearch(query.trim());
  useEffect(() => stopWatching, []);
  const shown = kind === "all" ? hits : hits.filter((hit) => hit.kind === kind);

  return (
    <List
      isLoading={isLoading}
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      searchBarPlaceholder="Search songs, albums, artists and playlists"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" onChange={setKind}>
          <List.Dropdown.Item title="Everything" value="all" />
          <List.Dropdown.Item title="Songs" value="song" icon={ICON.song} />
          <List.Dropdown.Item title="Albums" value="album" icon={ICON.album} />
          <List.Dropdown.Item title="Artists" value="artist" icon={ICON.artist} />
          <List.Dropdown.Item title="Playlists" value="playlist" icon={ICON.playlist} />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title={!query.trim() ? "Search for something to play" : isLoading ? "Searching" : "Nothing found"}
      />
      {shown.map((hit) => (
        <List.Item
          key={`${hit.kind}-${hit.id}`}
          icon={ICON[hit.kind]}
          title={hit.title}
          subtitle={hit.by}
          accessories={[{ text: hit.duration === null ? LABEL[hit.kind] : clock(hit.duration) }]}
          actions={<HitActions hit={hit} />}
        />
      ))}
    </List>
  );
}

function HitActions({ hit }: { hit: Hit }) {
  return (
    <ActionPanel>
      <Action
        title="Play"
        icon={Icon.Play}
        onAction={() =>
          performFromList(async () => {
            await send("play", hit.link);
            return `Playing ${hit.title}`;
          }, refreshSongs)
        }
      />
      <Action
        title="Play Next"
        icon={Icon.Forward}
        onAction={() => queue("play-next", hit, `${hit.title} plays next`)}
      />
      <Action title="Add to Queue" icon={Icon.Plus} onAction={() => queue("add", hit, `Added ${hit.title} to queue`)} />
      <Action
        title="Open in Sonora"
        icon={Icon.AppWindow}
        onAction={() =>
          performFromList(async () => {
            await openInSonora(hit.link);
            return `Opened ${hit.title}`;
          })
        }
      />
      <Action.CopyToClipboard title="Copy Link" content={hit.link} />
    </ActionPanel>
  );
}

/** How many are being queued. */
let queuing = 0;
let isClosed = false;

/** Goes back to Raycast's main search, but only after the last one is queued, since it ends this command. */
async function goBackIfDone() {
  if (isClosed && !queuing) await popToRoot();
}

/**
 * Leaves the window open, so several things can be queued in a row. Once it's closed, Raycast goes back to its main
 * search, so this one isn't still there the next time it opens.
 */
async function queue(command: "play-next" | "add", hit: Hit, done: string) {
  isClosed = false;
  queuing++;
  whenClosed(() => {
    isClosed = true;
    return goBackIfDone();
  });
  const toast = await showToast({ style: Toast.Style.Animated, title: `Queuing ${hit.title}` });
  try {
    await send(command, hit.link);
    toast.style = Toast.Style.Success;
    toast.title = done;
    await refreshSongs(["next-track"]);
  } catch (error) {
    await showError(error);
  } finally {
    queuing--;
  }
  await goBackIfDone();
}

function useSearch(text: string) {
  const [hits, setHits] = useState<Hit[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setIsLoading(Boolean(text));
    if (!text) return setHits([]);
    // Typing on drops the older search, so its late answer never replaces a newer one.
    const controller = new AbortController();
    const { signal } = controller;
    search(text, signal)
      .then(
        (found) => {
          if (!signal.aborted) setHits(found);
        },
        (error) => {
          if (signal.aborted) return;
          setHits([]);
          return showError(error);
        },
      )
      .finally(() => {
        if (!signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [text]);

  return { hits, isLoading };
}
