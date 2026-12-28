/**
 * Finds pictures for search results. Sonora doesn't pass them on, so they come from the music services' public pages,
 * without an account. Servers of your own have no such pages.
 */

/** How many to look up at a time. */
const AT_ONCE = 10;
/** Milliseconds between requests to Deezer, which refuses more than 50 in 5 seconds. */
const DEEZER_GAP = 110;
/** After this many failures in a row, such as without internet, the rest isn't tried. */
const MAX_FAILURES = 3;
const TIMEOUT = 10_000;
/** The address is within the first few kilobytes of a page, which can be a hundred times larger. */
const PAGE_LIMIT = 65_536;
/** In pixels. Enough for a list's small pictures on a sharp screen. */
const SIZE = 96;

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

/** The picture's address, null if there is none, or undefined if it hasn't been found yet. */
export const pictureOf = (link: string) => found.get(link);

/** Loads what makes requests ahead of time. That takes about 30 ms, in which nothing else can happen. */
export const prepare = () => void globalThis.Response;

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
  const left = links.filter((link) => !found.has(link) && sourceOf(link));
  if (!left.length) return undefined;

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

  findTogether(left).then((hasFound) => {
    if (hasFound && !isStopped) onFound();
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
  if (!ids.size) return false;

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
  return true;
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
    if (address) {
      if (!URL.canParse(address) || !PICTURE_HOST.test(new URL(address).host)) return undefined;
      // A copy: a part of a string keeps all of it in memory, which here is the whole page.
      return Buffer.from(address).toString();
    }
    if (page.length > PAGE_LIMIT) break;
  }
  return undefined;
}

async function fromEmbed(service: string, link: URL) {
  const response = await get(`${service}?format=json&url=${encodeURIComponent(link.href)}`);
  const answer = (await response?.json()) as { thumbnail_url?: string } | undefined;
  return answer?.thumbnail_url;
}

/** When the next request to Deezer can go out. */
let deezerIsFree = 0;

async function fromDeezer({ pathname }: URL) {
  const now = Date.now();
  const turn = Math.max(now, deezerIsFree);
  deezerIsFree = turn + DEEZER_GAP;
  if (turn > now) await new Promise((resolve) => setTimeout(resolve, turn - now));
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

/**
 * The address of a small picture, for services that offer several sizes. Once shown, one of 640 by
 * 640 takes 1.6 MB of memory, and one of 96 by 96 only 0.04 MB.
 */
function sized(address: string) {
  const { host } = new URL(address);
  if (host === "resources.tidal.com") return address.replace(/\/\d+x\d+\.jpg$/, "/160x160.jpg");
  if (host.endsWith(".dzcdn.net")) return address.replace(/\/\d+x\d+-/, `/${SIZE}x${SIZE}-`);
  if (host.endsWith(".sndcdn.com")) return address.replace(/-t500x500\./, "-large.");
  if (host.endsWith(".mzstatic.com")) return address.replace(/\/[^/]*$/, `/${SIZE}x${SIZE}cc.jpg`);
  if (host.endsWith(".googleusercontent.com")) return address.replace(/(=[^/]*)?$/, `=w${SIZE}-h${SIZE}-p-l90-rj`);
  // The smallest picture of a video without black bars.
  if (host === "i.ytimg.com") return address.replace(/\/[^/]*$/, "/mqdefault.jpg");
  return address;
}
