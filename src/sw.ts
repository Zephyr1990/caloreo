import { IdbFileBackup } from './lib/fileBackup';
import { OfflineFiles, type PrecacheEntry } from './lib/offline';

/** Only what is used here; TypeScript's "webworker" types clash with the DOM ones. */
interface WorkerEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEvent extends WorkerEvent {
  request: Request;
  respondWith(r: Promise<Response>): void;
}
interface MessageFromPage extends MessageEvent, WorkerEvent {
  waitUntil(p: Promise<unknown>): void;
}
interface Worker {
  __WB_MANIFEST: PrecacheEntry[];
  registration: { scope: string };
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', f: (e: WorkerEvent) => void): void;
  addEventListener(type: 'fetch', f: (e: FetchEvent) => void): void;
  addEventListener(type: 'message', f: (e: MessageFromPage) => void): void;
}
declare const self: Worker;

const scope = self.registration.scope;
const files = new OfflineFiles(self.__WB_MANIFEST, scope, caches, (r) => fetch(r), new IdbFileBackup());

self.addEventListener('install', (e) => e.waitUntil(files.install().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  e.respondWith(request.mode === 'navigate' ? files.page(request) : files.file(request));
});

self.addEventListener('message', (e) => {
  const port = e.ports[0];
  if (e.data === 'started') {
    e.waitUntil(files.repair().then(() => files.removeOlder()));
  } else if (e.data === 'status' && port) {
    e.waitUntil(files.repair().then((s) => port.postMessage(s)));
  }
});
