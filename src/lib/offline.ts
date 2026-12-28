import type { FileBackup } from './fileBackup';

/**
 * The part of the service worker that keeps the app working without internet. No service worker
 * globals here, so it can be tested in Node.
 *
 * Every build has its own cache and, once it has started, a second copy in IndexedDB, because
 * Safari was seen with the service worker running but its cache empty. A missing file is looked up
 * in that copy, in the other builds' caches and then on the network; gaps are filled in again.
 * Older builds are removed only after the new one has actually started once.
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
    private readonly backup: FileBackup,
  ) {
    const byUrl = new Map(entries.map((e) => [new URL(e.url, scope).href, e.revision]));
    this.urls = [...byUrl.keys()];
    this.hashed = new Set(this.urls.filter((u) => byUrl.get(u) === null));
    this.shell = new URL(SHELL, scope).href;
    this.cacheName = CACHE_PREFIX + hash([...byUrl].map(([u, r]) => `${u} ${r}`).sort().join('\n'));
  }

  /** Saves all files of this build. Throws when any is missing, so a partial build never takes over. */
  async install(): Promise<void> {
    const names = [...(await this.caches.keys()).filter(isAppCache), ...(await this.backup.builds().catch(() => []))];
    const older = [...new Set(names)].filter((n) => n !== this.cacheName);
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

  /** A file counts as saved when it is in the cache or in the second copy: either is enough to start. */
  async status(): Promise<OfflineStatus> {
    const [cached, copied] = await Promise.all([this.inCache(), this.inBackup()]);
    return { total: this.urls.length, cached: this.urls.filter((u) => cached.has(u) || copied.has(u)).length };
  }

  /** Fills in files missing from the cache or from the second copy. Does nothing when there are none. */
  async repair(): Promise<OfflineStatus> {
    const [cached, copied] = await Promise.all([this.inCache(), this.inBackup()]);
    await this.fill(this.urls.filter((u) => !cached.has(u))).catch(() => undefined);
    await Promise.allSettled(
      this.urls.filter((u) => !copied.has(u)).map(async (u) => this.backup.put(this.cacheName, u, await this.load(u))),
    );
    return this.status();
  }

  /** Removes caches older than this build. Call only once a page of this build is running. */
  async removeOlder(): Promise<void> {
    const { total, cached } = await this.status();
    if (cached < total) return;
    const cache = await this.caches.open(this.cacheName);
    const record = await cache.match(new URL(OLDER, this.scope).href);
    if (!record) return;
    const older = (await record.json()) as string[];
    await Promise.all(older.map((n) => this.caches.delete(n)));
    await Promise.allSettled(older.map((n) => this.backup.delete(n)));
  }

  private async inCache(): Promise<Set<string>> {
    const cache = await this.caches.open(this.cacheName);
    return new Set((await cache.keys()).map((r) => r.url));
  }

  private async inBackup(): Promise<Set<string>> {
    return new Set(await this.backup.urls(this.cacheName).catch(() => []));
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
    const saved = this.hashed.has(url) ? await this.find(url) : await this.own(url);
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

  private async own(url: string): Promise<Response | undefined> {
    const cached = await (await this.caches.open(this.cacheName)).match(url, { ignoreVary: true });
    return cached ?? (await this.backup.get(this.cacheName, url).catch(() => undefined));
  }

  private async find(url: string): Promise<Response | undefined> {
    const own = await this.own(url);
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
