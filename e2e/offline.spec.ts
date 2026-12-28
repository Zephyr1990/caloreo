import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

test('starts without internet, keeps counters and says whether it is ready', async ({ page, context }) => {
  const external: string[] = [];
  page.on('request', (r) => !r.url().startsWith('http://localhost') && r.url().startsWith('http') && external.push(r.url()));
  await page.goto('./');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto('./#/settings');
  await expect(page.getByRole('status', { name: 'Praca bez internetu' })).toContainText('Gotowa');

  await page.close();
  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.goto('./');
  await expect(offline.getByRole('heading', { name: 'Dziś' })).toBeVisible();
  expect(await offline.evaluate(async () => (await document.fonts.load('16px Figtree', 'aż')).length)).toBe(2);

  await offline.goto('./#/counters');
  await offline.getByRole('link', { name: /Dodaj licznik|Nowy licznik/ }).or(offline.getByRole('button', { name: /Dodaj licznik|Nowy licznik/ })).first().click();
  await offline.getByLabel('Nazwa').fill('Kawa');
  await offline.getByRole('button', { name: /Zapisz|Dodaj/ }).first().click();
  await expect(offline.getByText('Kawa').first()).toBeVisible();
  await offline.reload();
  await offline.goto('./#/counters');
  await expect(offline.getByText('Kawa').first()).toBeVisible();
  expect(external).toEqual([]);
});

test('starts without internet even when the browser has emptied the cache', async ({ page, context }) => {
  await page.goto('./');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto('./#/settings');
  await expect(page.getByRole('status', { name: 'Praca bez internetu' })).toContainText('Gotowa');
  await page.evaluate(async () => {
    for (const name of await caches.keys()) await caches.delete(name);
  });
  await context.setOffline(true);
  await page.goto('./?x');
  await expect(page.getByRole('heading', { name: 'Dziś' })).toBeVisible();
});

test('without saved files shows a Polish message, and works again after one visit online', async ({ page, context }) => {
  await page.goto('./');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto('./#/settings');
  await expect(page.getByRole('status', { name: 'Praca bez internetu' })).toContainText('Gotowa');
  await page.evaluate(async () => {
    for (const name of await caches.keys()) await caches.delete(name);
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('caloreo-files');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('files', 'readwrite');
        tx.objectStore('files').clear();
        tx.oncomplete = () => (open.result.close(), resolve());
      };
    });
  });
  await context.setOffline(true);
  await page.goto('./?x');
  await expect(page.getByRole('heading', { name: 'Brak plików aplikacji' })).toBeVisible();

  await context.setOffline(false);
  await page.goto('./');
  await page.goto('./#/settings');
  await expect(page.getByRole('status', { name: 'Praca bez internetu' })).toContainText('Gotowa');
  await context.setOffline(true);
  await page.goto('./?y');
  await expect(page.getByRole('heading', { name: 'Dziś' })).toBeVisible();
});
