import { expect, test, type Page } from '@playwright/test';

const DEC_31 = new Date('2026-12-31T23:58:00+01:00');
const list = (page: Page) => page.getByRole('region', { name: 'Twoje liczniki' });

async function coffeeWithOneTap(page: Page) {
  await page.clock.install({ time: DEC_31 });
  await page.goto('./#/counters');
  await page.getByRole('link', { name: 'Dodaj licznik' }).click();
  await page.getByLabel('Nazwa').fill('Kawa');
  await page.getByLabel('Liczę od dnia').fill('2026-12-25');
  await page.getByRole('button', { name: 'Zapisz licznik' }).click();
  await list(page).getByRole('button', { name: '+1: Kawa' }).click();
  await expect(list(page)).toContainText('dziś 1');
}

const values = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Record<string, number>>((resolve, reject) => {
        const open = indexedDB.open('caloreo');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('counterEntries').objectStore('counterEntries').getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(Object.fromEntries(all.result.map((e: { date: string; value: number }) => [e.date, e.value])));
          };
        };
      }),
  );

test('counters left open over New Year start from zero and count to the new day', async ({ page }) => {
  await coffeeWithOneTap(page);
  await page.clock.runFor('05:00');
  await expect(page.getByRole('button', { name: 'Rok 2027' })).toBeVisible();
  await expect(list(page)).not.toContainText('dziś 1');
  await list(page).getByRole('button', { name: '+1: Kawa' }).click();
  await expect(list(page)).toContainText('dziś 1');
  expect(await values(page)).toEqual({ '2026-12-31': 1, '2027-01-01': 1 });
});

test('coming back to the app the next morning shows the new day', async ({ page }) => {
  await coffeeWithOneTap(page);
  await page.goto('./#/');
  await expect(page.getByText(/31 grudnia/).first()).toBeVisible();
  // Asleep in the background: the clock moves on, timers do not run.
  await page.clock.setSystemTime(new Date('2027-01-01T08:00:00+01:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText(/1 stycznia/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dziś' })).toBeVisible();
});

test('midnight keeps the day and the values being filled in', async ({ page }) => {
  await coffeeWithOneTap(page);
  await page.goto('./#/counters/entry');
  await expect(page.getByText(/30 grudnia/).first()).toBeVisible();
  const field = page.getByRole('textbox', { name: /Kawa/ });
  await field.fill('4');
  await page.clock.runFor('05:00');
  await expect(page.getByText(/30 grudnia/).first()).toBeVisible();
  await expect(field).toHaveValue('4');
});
