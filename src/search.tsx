import { Action, ActionPanel, Icon, LaunchProps, List, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { clock, Hit, openInSonora, performFromList, refreshSongs, search, send, showError } from "./sonora";

const ICON = { song: Icon.Music, album: Icon.Cd, artist: Icon.Person, playlist: Icon.List };
const LABEL = { song: "Song", album: "Album", artist: "Artist", playlist: "Playlist" };

export default function Search({ fallbackText }: LaunchProps) {
  const [query, setQuery] = useState(fallbackText ?? "");
  const [kind, setKind] = useState("all");
  const { hits, isLoading } = useSearch(query.trim());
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
        onAction={() =>
          performFromList(
            async () => {
              await showToast({ style: Toast.Style.Animated, title: `Queuing ${hit.title}` });
              await send("play-next", hit.link);
              return `${hit.title} plays next`;
            },
            () => refreshSongs(["next-track"]),
          )
        }
      />
      <Action title="Add to Queue" icon={Icon.Plus} onAction={() => addToQueue(hit)} />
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

/** Leaves the window open, so several things can be queued in a row. */
async function addToQueue(hit: Hit) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Queuing ${hit.title}` });
  try {
    await send("add", hit.link);
    toast.style = Toast.Style.Success;
    toast.title = `Added ${hit.title} to queue`;
    await refreshSongs(["next-track"]);
  } catch (error) {
    await showError(error);
  }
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
