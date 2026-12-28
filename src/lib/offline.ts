/**
 * The part of the service worker that keeps the app working without internet. No service worker
 * globals here, so it can be tested in Node.
 *
 * Every build has its own cache. A file missing from it is looked up in the other builds' caches,
 * then on the network, and a cache with gaps is filled in again while online. Older caches are
 * removed only after the new build has actually started once.
 */

export interface PrecacheEntry {
  url: string;
  revision: string | null;
}

export interface OfflineStatus {
  total: number;
  cached: number;
}

type Fetcher = (request: Request) => Promise<Response>;

const CACHE_PREFIX = 'caloreo-app-';
/** Caches of the Workbox service worker used before; its keys have ?__WB_REVISION__=... */
const LEGACY_PREFIX = 'workbox-precache';
const LEGACY_FONTS = 'google-fonts';
const SHELL = 'index.html';
/** Record in a build's cache: names of the caches that were there before it. */
const OLDER = '__older-caches';

const OFFLINE_PAGE = `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Caloreo</title><body style="font:17px/1.5 -apple-system,system-ui,sans-serif;margin:0;padding:20vh 24px;text-align:center;color-scheme:light dark"><h1 style="font-size:22px">Brak plików aplikacji</h1><p>Otwórz Caloreo raz z internetem, żeby zapisać aplikację na telefonie. Twoje dane nie zostały usunięte.</p><p><a href="./">Spróbuj ponownie</a></p></body></html>`;

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export class OfflineFiles {
  readonly cacheName: string;
  private readonly urls: string[];
  /** Files with a content hash in the name: the same URL always has the same content. */
  private readonly hashed: Set<string>;
  private readonly shell: string;

  constructor(
    entries: readonly PrecacheEntry[],
    private readonly scope: string,
    private readonly caches: CacheStorage,
    private readonly fetcher: Fetcher,
  ) {
    const byUrl = new Map(entries.map((e) => [new URL(e.url, scope).href, e.revision]));
    this.urls = [...byUrl.keys()];
    this.hashed = new Set(this.urls.filter((u) => byUrl.get(u) === null));
    this.shell = new URL(SHELL, scope).href;
    this.cacheName = CACHE_PREFIX + hash([...byUrl].map(([u, r]) => `${u} ${r}`).sort().join('\n'));
  }

  /** Saves all files of this build. Throws when any is missing, so a partial build never takes over. */
  async install(): Promise<void> {
    const older = (await this.caches.keys()).filter((n) => n !== this.cacheName && isAppCache(n));
    const cache = await this.caches.open(this.cacheName);
    await this.fill(this.urls);
    await cache.put(new URL(OLDER, this.scope).href, new Response(JSON.stringify(older)));
  }

  /** The page of the app: from this build, an older one or the network; never the browser's error page. */
  async page(request: Request): Promise<Response> {
    const saved = await this.find(this.shell);
    if (saved) return saved;
    try {
      return await this.fetcher(request);
    } catch {
      return new Response(OFFLINE_PAGE, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
  }

  async file(request: Request): Promise<Response> {
    return (await this.find(request.url)) ?? this.fetcher(request);
  }

  async status(): Promise<OfflineStatus> {
    return { total: this.urls.length, cached: this.urls.length - (await this.missing()).length };
  }

  /** Downloads files that disappeared from this build's cache. Does nothing when there are none. */
  async repair(): Promise<OfflineStatus> {
    const missing = await this.missing();
    if (missing.length) await this.fill(missing).catch(() => undefined);
    return this.status();
  }

  /** Removes caches older than this build. Call only once a page of this build is running. */
  async removeOlder(): Promise<void> {
    if ((await this.missing()).length) return;
    const cache = await this.caches.open(this.cacheName);
    const record = await cache.match(new URL(OLDER, this.scope).href);
    if (!record) return;
    const older = (await record.json()) as string[];
    await Promise.all(older.filter((n) => n !== this.cacheName).map((n) => this.caches.delete(n)));
  }

  private async missing(): Promise<string[]> {
    const cache = await this.caches.open(this.cacheName);
    const saved = new Set((await cache.keys()).map((r) => r.url));
    return this.urls.filter((u) => !saved.has(u));
  }

  private async fill(urls: readonly string[]): Promise<void> {
    const files = await Promise.all(urls.map(async (url) => [url, await this.load(url)] as const));
    const cache = await this.caches.open(this.cacheName);
    // The page goes last: a cache with the page also has everything the page needs.
    const rest = files.filter(([url]) => url !== this.shell);
    await Promise.all(rest.map(([url, response]) => cache.put(url, response)));
    for (const [url, response] of files) if (url === this.shell) await cache.put(url, response);
  }

  private async load(url: string): Promise<Response> {
    const saved = this.hashed.has(url) ? await this.find(url) : undefined;
    if (saved) return saved;
    const response = await this.fetcher(new Request(url, { cache: 'reload' }));
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const body = await response.blob();
    // After a newer deployment the server has another page, which needs files this build does not have.
    if (url === this.shell && !this.ownPage(await body.text())) throw new Error('page of another build');
    // Copied, because Safari refuses pages from a response that was redirected.
    return new Response(body, { headers: { 'content-type': response.headers.get('content-type') ?? 'application/octet-stream' } });
  }

  private ownPage(html: string): boolean {
    const used = [...html.matchAll(/(?:src|href)="([^"]*assets\/[^"]+)"/g)].map((m) => new URL(m[1], this.scope).href);
    return used.every((u) => this.urls.includes(u));
  }

  private async find(url: string): Promise<Response | undefined> {
    const own = await (await this.caches.open(this.cacheName)).match(url, { ignoreVary: true });
    if (own) return own;
    const others = (await this.caches.keys()).filter((n) => n !== this.cacheName && isAppCache(n)).reverse();
    for (const name of others) {
      const found = await (await this.caches.open(name)).match(url, { ignoreVary: true, ignoreSearch: true });
      if (found) return found;
    }
    return undefined;
  }
}

function isAppCache(name: string): boolean {
  return name.startsWith(CACHE_PREFIX) || name.startsWith(LEGACY_PREFIX) || name === LEGACY_FONTS;
}
