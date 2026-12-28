import type { OfflineStatus } from './offline';

/** How often to look for a new version when the app comes back to the screen. */
const UPDATE_EVERY_MS = 10 * 60_000;

/** Registers the service worker, checks for new versions and switches to them when nothing is being typed. */
export function startServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let touched = false;
  for (const type of ['pointerdown', 'keydown', 'input']) {
    window.addEventListener(type, () => (touched = true), { once: true, capture: true });
  }

  let controlled = sw.controller !== null;
  sw.controller?.postMessage('started');
  sw.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true;
      sw.controller?.postMessage('started');
    } else if (!touched) {
      window.location.reload();
    }
    // Otherwise the new version shows up at the next start; reloading now could lose unsaved input.
  });

  let checked = 0;
  const check = (registration: ServiceWorkerRegistration) => {
    if (Date.now() - checked < UPDATE_EVERY_MS) return;
    checked = Date.now();
    registration.update().catch(() => undefined);
  };
  sw.register('./sw.js', { scope: './' }).then(
    (registration) => {
      check(registration);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check(registration));
    },
    () => undefined,
  );
}

/** Asks the service worker whether all files are saved (it downloads missing ones first). null = no answer. */
export function offlineStatus(timeoutMs = 15_000): Promise<OfflineStatus | null> {
  const controller = 'serviceWorker' in navigator ? navigator.serviceWorker.controller : null;
  if (!controller) return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), timeoutMs);
    channel.port1.onmessage = (e: MessageEvent<OfflineStatus>) => {
      clearTimeout(timer);
      resolve(e.data);
    };
    controller.postMessage('status', [channel.port2]);
  });
}
