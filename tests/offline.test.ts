import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IdbFileBackup } from '../src/lib/fileBackup';
import { OfflineFiles, type PrecacheEntry } from '../src/lib/offline';

const SCOPE = 'https://example.com/caloreo/';
const at = (path: string) => new URL(path, SCOPE).href;

class FakeCache {
  files = new Map<string, Response>();
  async match(key: RequestInfo | URL, options?: CacheQueryOptions) {
    const bare = (u: string) => (options?.ignoreSearch ? u.split('?')[0] : u);
    const url = bare(urlOf(key));
    return [...this.files].find(([u]) => bare(u) === url)?.[1].clone();
  }
  async put(key: RequestInfo | URL, response: Response) {
    this.files.set(urlOf(key), response);
  }
  async keys() {
    return [...this.files.keys()].map((u) => new Request(u));
  }
}

class FakeCaches {
  all = new Map<string, FakeCache>();
  async open(name: string) {
    if (!this.all.has(name)) this.all.set(name, new FakeCache());
    return this.all.get(name)!;
  }
  async keys() {
    return [...this.all.keys()];
  }
  async delete(name: string) {
    return this.all.delete(name);
  }
}

const urlOf = (key: RequestInfo | URL) => (key instanceof Request ? key.url : String(key));
const page = (build: string) => `<script src="./assets/index-${build}.js"></script>`;
const entries = (build: string): PrecacheEntry[] => [
  { url: 'index.html', revision: build },
  { url: `assets/index-${build}.js`, revision: null },
  { url: 'assets/shared-1.js', revision: null },
];

let caches: FakeCaches;
let server: Record<string, string>;
let online: boolean;
let requested: string[];
let backup: IdbFileBackup;

const deploy = (build: string) => {
  server = { 'index.html': page(build), [`assets/index-${build}.js`]: `code ${build}`, 'assets/shared-1.js': 'shared' };
};
const build = (name: string) =>
  new OfflineFiles(entries(name), SCOPE, caches as unknown as CacheStorage, async (request) => {
    requested.push(request.url);
    if (!online) throw new TypeError('Load failed');
    const body = server[request.url.slice(SCOPE.length) || 'index.html'];
    return body === undefined ? new Response('', { status: 404 }) : new Response(body);
  }, backup);
const text = async (r: Promise<Response>) => (await r).text();

beforeEach(async () => {
  await backup?.destroy();
  backup = new IdbFileBackup();
  caches = new FakeCaches();
  requested = [];
  online = true;
  deploy('a');
});

describe('OfflineFiles', () => {
  it('serves the page and files without internet after install', async () => {
    const a = build('a');
    await a.install();
    online = false;
    expect(await text(a.page(new Request(SCOPE)))).toBe(page('a'));
    expect(await text(a.file(new Request(at('assets/index-a.js'))))).toBe('code a');
    expect(await a.status()).toEqual({ total: 3, cached: 3 });
  });

  it('does not install when a file is missing', async () => {
    delete server['assets/shared-1.js'];
    await expect(build('a').install()).rejects.toThrow();
  });

  it('does not install the page of a newer deployment', async () => {
    server['index.html'] = page('b');
    await expect(build('a').install()).rejects.toThrow('another build');
  });

  it('keeps the older build until the new one has started, then removes only older ones', async () => {
    const a = build('a');
    await a.install();
    deploy('b');
    const b = build('b');
    requested = [];
    await b.install();
    expect(requested).not.toContain(at('assets/shared-1.js'));
    expect(await text(b.file(new Request(at('assets/index-a.js'))))).toBe('code a');

    await a.removeOlder();
    expect(await caches.keys()).toEqual([a.cacheName, b.cacheName]);
    await b.removeOlder();
    expect(await caches.keys()).toEqual([b.cacheName]);
  });

  it('uses and later removes the cache of the previous Workbox service worker', async () => {
    const old = await caches.open('workbox-precache-v2-https://example.com/caloreo/');
    await old.put(at('index.html?__WB_REVISION__=x'), new Response('old page'));
    const a = build('a');
    online = false;
    expect(await text(a.page(new Request(SCOPE)))).toBe('old page');
    online = true;
    await a.install();
    await a.removeOlder();
    expect(await caches.keys()).toEqual([a.cacheName]);
  });

  it('starts from the second copy when the browser empties the cache, and removes old copies', async () => {
    const a = build('a');
    await a.install();
    await a.repair();
    for (const cache of caches.all.values()) cache.files.clear();
    online = false;
    const response = await a.page(new Request(SCOPE));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(page('a'));
    expect(await text(a.file(new Request(at('assets/index-a.js'))))).toBe('code a');
    expect(await a.status()).toEqual({ total: 3, cached: 3 });

    online = true;
    deploy('b');
    const b = build('b');
    await b.install();
    await b.repair();
    await b.removeOlder();
    expect(await backup.builds()).toEqual([b.cacheName]);
    expect(await caches.keys()).toEqual([b.cacheName]);
  });

  it('shows its own page, not a browser error, when nothing is saved, and repairs itself online', async () => {
    const a = build('a');
    await a.install();
    (await caches.open(a.cacheName)).files.clear();
    online = false;
    const response = await a.page(new Request(SCOPE));
    expect(response.status).toBe(503);
    expect(await response.text()).toContain('Twoje dane nie zostały usunięte');
    expect(await a.repair()).toEqual({ total: 3, cached: 0 });

    online = true;
    expect(await a.repair()).toEqual({ total: 3, cached: 3 });
    online = false;
    expect(await text(a.page(new Request(SCOPE)))).toBe(page('a'));
  });
});
