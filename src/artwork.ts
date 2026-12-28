/**
 * Finds pictures for search results. Sonora doesn't pass them on, so they come from the music services' public pages,
 * without an account. Servers of your own have no such pages.
 */

/** How many to look up at a time, which keeps within the services' limits. */
const AT_ONCE = 4;
/** After this many failures in a row, such as without internet, the rest isn't tried. */
const MAX_FAILURES = 3;
const TIMEOUT = 10_000;
/** The address is within the first few kilobytes of a page, which can be a hundred times larger. */
const PAGE_LIMIT = 65_536;
/** Enough for the largest size a picture is shown at, on a sharp screen. */
const SIZE = 360;

/** Every picture found so far, by the link of what it shows. Null is for those without one. */
const found = new Map<string, string | null>();
const underway = new Map<string, Promise<void>>();

type Source = (link: URL) => Promise<string | undefined>;

const SOURCES: Record<string, Source> = {
  "music.apple.com": fromPage,
  "music.youtube.com": fromPage,
  "tidal.com": fromPage,
  "www.deezer.com": fromDeezer,
  "open.spotify.com": (link) => fromEmbed("https://open.spotify.com/oembed", link),
  "soundcloud.com": (link) => fromEmbed("https://soundcloud.com/oembed", link),
};

function sourceOf(link: string) {
  if (!URL.canParse(link)) return undefined;
  const { protocol, host } = new URL(link);
  return protocol === "https:" && Object.hasOwn(SOURCES, host) ? SOURCES[host] : undefined;
}

/** Whether the link's service shows its pictures to everyone. */
export const hasPictures = (link: string) => sourceOf(link) !== undefined;

/** The picture's address, null if there is none, or undefined if it hasn't been found yet. */
export const pictureOf = (link: string) => found.get(link);

/** Finds one picture, unless that's already done or underway. */
export async function findPicture(link: string): Promise<void> {
  for (let other; !found.has(link) && (other = underway.get(link));) await other;
  const source = sourceOf(link);
  if (found.has(link) || !source) return;
  const search = source(new URL(link))
    .then((address) => void found.set(link, address ? sized(address) : null))
    .finally(() => underway.delete(link));
  underway.set(link, search);
  await search;
}

/** Finds pictures from the first link to the last, and calls `onFound` as they come in. Returns what stops it. */
export function findPictures(links: string[], onFound: () => void) {
  let isStopped = false;
  let failures = 0;
  const left = links.filter((link) => hasPictures(link) && !found.has(link));

  async function work() {
    while (!isStopped && failures < MAX_FAILURES && left.length) {
      try {
        await findPicture(left.shift()!);
        failures = 0;
        if (!isStopped) onFound();
      } catch {
        failures++;
      }
    }
  }

  findTogether(left).then(() => {
    if (!isStopped) onFound();
    for (let count = 0; count < AT_ONCE; count++) work();
  });
  return () => {
    isStopped = true;
  };
}

/** Apple Music gives those of songs and albums in one answer. Any it leaves out are looked up on their own. */
async function findTogether(links: string[]) {
  const ids = new Map<string, string>();
  let country = "";
  for (const link of links) {
    const [, place, id] = /^https:\/\/music\.apple\.com\/(\w+)\/(?:song|album)\/(\d+)$/.exec(link) ?? [];
    if (!id || underway.has(link)) continue;
    country = place;
    ids.set(id, link);
  }
  if (!ids.size) return;

  type Result = { trackId?: number; collectionId?: number; artworkUrl100?: string };
  const search = get(`https://itunes.apple.com/lookup?country=${country}&id=${[...ids.keys()].join()}`)
    .then((response) => response?.json() as Promise<{ results: Result[] } | undefined>)
    .then((answer) => {
      for (const { trackId, collectionId, artworkUrl100 } of answer?.results ?? []) {
        const link = ids.get(String(trackId ?? collectionId));
        if (link && artworkUrl100) found.set(link, sized(artworkUrl100));
      }
    })
    .catch(() => {})
    .finally(() => ids.forEach((link) => underway.delete(link)));
  ids.forEach((link) => underway.set(link, search));
  await search;
}

/** Undefined if there's no such thing. Fails if the service can't tell right now. */
async function get(address: string | URL, options?: RequestInit) {
  const response = await fetch(address, { signal: AbortSignal.timeout(TIMEOUT), ...options });
  if (response.status === 403 || response.status === 429 || response.status >= 500) {
    throw new Error(`Refused with ${response.status}`);
  }
  return response.status < 400 ? response : undefined;
}

/** Where the services keep their pictures. Pages without one name a logo from elsewhere. */
const PICTURE_HOST = /(^|\.)(mzstatic\.com|googleusercontent\.com|ggpht\.com|ytimg\.com|resources\.tidal\.com)$/;

/** The picture that a page gives to be shown with links to it. */
async function fromPage(link: URL) {
  const response = await get(link);
  if (!response?.body) return undefined;
  const decoder = new TextDecoder();
  let page = "";
  for await (const part of response.body) {
    page += decoder.decode(part, { stream: true });
    const address = /<meta property="og:image" content="([^"]*)"/.exec(page)?.[1].replaceAll("&amp;", "&");
    if (address) return URL.canParse(address) && PICTURE_HOST.test(new URL(address).host) ? address : undefined;
    if (page.length > PAGE_LIMIT) break;
  }
  return undefined;
}

async function fromEmbed(service: string, link: URL) {
  const response = await get(`${service}?format=json&url=${encodeURIComponent(link.href)}`);
  const answer = (await response?.json()) as { thumbnail_url?: string } | undefined;
  return answer?.thumbnail_url;
}

async function fromDeezer({ pathname }: URL) {
  const address = `https://api.deezer.com${pathname}`;
  if (!pathname.startsWith("/track/")) {
    // Only where it leads matters, not the picture itself.
    const response = await get(`${address}/image?size=big`, { redirect: "manual" });
    return response?.headers.get("location") ?? undefined;
  }
  const response = await get(address);
  type Answer = { album?: { cover_big?: string }; error?: { code: number } };
  const answer = (await response?.json()) as Answer | undefined;
  if (answer?.error?.code === 4) throw new Error("Deezer's limit is reached");
  return answer?.album?.cover_big;
}

/** The address of a square picture of a suitable size, for services that make any size. */
function sized(address: string) {
  const { host } = new URL(address);
  if (host.endsWith(".mzstatic.com")) return address.replace(/\/[^/]*$/, `/${SIZE}x${SIZE}cc.jpg`);
  if (host.endsWith(".googleusercontent.com")) return address.replace(/(=[^/]*)?$/, `=w${SIZE}-h${SIZE}-p-l90-rj`);
  // Smaller sizes of a video's picture have black bars, except this one.
  if (host === "i.ytimg.com" && !isWide(address)) return address.replace(/\/[^/]*$/, "/mqdefault.jpg");
  return address;
}

/** Whether it's a picture of a video, not a square one. */
const isWide = (address: string) => /^https:\/\/i\.ytimg\.com\/.*\/(maxresdefault|mqdefault)\.jpg/.test(address);

/** The largest height, in points, that fits above the details of a list's item without being cut off. */
const HEIGHT = 180;

/** Shows a picture above the details of a list's item. */
export function pictureMarkdown(address: string, text: string) {
  return `![${text}](${withSize(address, isWide(address) ? (HEIGHT * 16) / 9 : HEIGHT)})`;
}

/** The address, with the size Raycast should draw the picture at. */
function withSize(address: string, width: number) {
  try {
    const url = new URL(address);
    url.searchParams.set("raycast-width", String(width));
    url.searchParams.set("raycast-height", String(HEIGHT));
    return url.href.replace(/[()]/g, (bracket) => (bracket === "(" ? "%28" : "%29"));
  } catch {
    return address;
  }
}
