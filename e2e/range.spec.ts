import { expect, test } from '@playwright/test';

const entry = (date: string, value: number) => ({
  id: `k|${date}`, counterId: 'k', date, value, taps: [], source: 'import', updatedAt: '2026-01-01T00:00:00Z',
});

test('counters can add up chosen days; by default they count the current year', async ({ page }, testInfo) => {
  await page.clock.install({ time: new Date('2027-01-02T10:00:00+01:00') });
  const at = '2026-01-01T00:00:00Z';
  const backup = {
    app: 'caloreo', version: 4, exportedAt: at, meals: [],
    counters: [{ id: 'k', name: 'Kawa', unit: 'szt.', color: '#8A5A2B', order: 0, limit: null, start: null, since: '2026-01-01', archived: false, createdAt: at, updatedAt: at }],
    counterEntries: [entry('2026-01-01', 1), entry('2026-06-30', 20), entry('2026-12-31', 300), entry('2027-01-01', 5)],
  };
  const file = testInfo.outputPath('kopia.json');
  await (await import('node:fs/promises')).writeFile(file, JSON.stringify(backup));
  await page.goto('./#/settings');
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText(/Zaimportowano/)).toBeVisible();

  const row = page.getByRole('link', { name: /Kawa/ });
  await page.goto('./#/counters');
  await expect(page.getByRole('button', { name: 'Rok 2027' })).toBeVisible();
  await expect(row).toHaveText(/5$/);

  await page.getByRole('link', { name: 'Inny zakres dat' }).click();
  await page.getByLabel('Wybrany zakres dat').check();
  await expect(page.getByLabel('Od dnia')).toHaveValue('2026-01-01');
  await expect(page.getByLabel('Do dnia')).toHaveValue('2026-12-31');
  await page.getByRole('link', { name: 'Pokaż liczniki' }).click();
  const chosen = page.getByRole('region', { name: 'Wybrany zakres' });
  await expect(chosen).toContainText('01.01 do 31.12.2026');
  await expect(row).toHaveText(/321$/);

  await row.click();
  await expect(page.getByText('01.01 do 31.12.2026')).toBeVisible();
  await expect(page.locator('.hero-value')).toHaveText('321');
  await expect(page.getByRole('region', { name: 'Miesiące 2026' })).toBeVisible();

  // The state on one day: from 1 January to that day. A wrong order of dates changes nothing.
  await page.goto('./#/settings/counters');
  await page.getByLabel('Do dnia').fill('2026-06-30');
  await page.getByLabel('Od dnia').fill('2026-07-01');
  await expect(page.getByRole('status').filter({ hasText: 'Podaj obie daty' })).toBeVisible();
  await page.goto('./#/counters');
  await page.reload();
  await expect(row).toHaveText(/21$/);

  // +1 still goes to today, outside the range.
  await page.getByRole('button', { name: '+1: Kawa' }).click();
  await expect(row).toContainText('dziś 1');
  await expect(row).toHaveText(/21$/);
  await chosen.getByRole('button', { name: 'Wróć do roku 2027' }).click();
  await expect(row).toHaveText(/6$/);
});
