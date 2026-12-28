import { Action, ActionPanel, Icon, Image, LaunchProps, List, popToRoot, showToast, Toast } from "@raycast/api";
import { memo, useEffect, useMemo, useState } from "react";
import { findPicture, findPictures, pictureOf, prepare } from "./artwork";
import { clock, Hit, openInSonora, performFromList, refreshSongs, search, send, showError } from "./sonora";
import { stopWatching, whenClosed } from "./when-closed";

const ICON = { song: Icon.Music, album: Icon.Cd, artist: Icon.Person, playlist: Icon.List };
const LABEL = { song: "Song", album: "Album", artist: "Artist", playlist: "Playlist" };

export default function Search({ fallbackText }: LaunchProps) {
  const [query, setQuery] = useState(fallbackText ?? "");
  const [kind, setKind] = useState("all");
  const { hits, isLoading } = useSearch(query.trim());
  useEffect(() => stopWatching, []);
  const shown = useMemo(() => (kind === "all" ? hits : hits.filter((hit) => hit.kind === kind)), [hits, kind]);
  const redraw = usePictures(shown);

  return (
    <List
      isLoading={isLoading}
      searchText={query}
      onSearchTextChange={setQuery}
      throttle
      onSelectionChange={(id) => {
        const hit = shown.find((each) => idOf(each) === id);
        // Its turn may not come for a while. Without a picture, the icon stays.
        if (hit && pictureOf(hit.link) === undefined) findPicture(hit.link).then(redraw, () => {});
      }}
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
        <Result key={idOf(hit)} hit={hit} picture={pictureOf(hit.link)} />
      ))}
    </List>
  );
}

const idOf = (hit: Hit) => `${hit.kind}-${hit.id}`;

/** Only drawn again when its picture comes in, not with every key pressed or other picture found. */
const Result = memo(function Result({ hit, picture }: { hit: Hit; picture?: string | null }) {
  return (
    <List.Item
      id={idOf(hit)}
      icon={picture ? { source: picture, fallback: ICON[hit.kind], mask: Image.Mask.RoundedRectangle } : ICON[hit.kind]}
      title={hit.title}
      subtitle={hit.by}
      accessories={[{ text: hit.duration === null ? LABEL[hit.kind] : clock(hit.duration) }]}
      actions={<HitActions hit={hit} />}
    />
  );
});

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

/** How often the list is redrawn while pictures come in, in milliseconds. */
const REDRAW = 100;

/** Finds pictures from the top, for `pictureOf` to give. Returns what draws the ones found since the last time. */
function usePictures(hits: Hit[]) {
  const [, setTurn] = useState(0);
  const [redraw, stop] = useMemo(() => {
    let timer: NodeJS.Timeout | undefined;
    const draw = () => {
      timer = undefined;
      setTurn((before) => before + 1);
    };
    return [() => void (timer ??= setTimeout(draw, REDRAW)), () => clearTimeout(timer)];
  }, []);
  useEffect(() => stop, []);
  useEffect(
    () =>
      findPictures(
        hits.map(({ link }) => link),
        redraw,
      ),
    [hits],
  );
  return redraw;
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
    // Sonora takes longer to answer than this, so it's free now but would hold up the results.
    setImmediate(prepare);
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
