import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { CORS, dateKey as dayKey, mockAnthropic, useApiKey } from './helpers';

test('creates a counter, counts with +1, fills in yesterday and fixes a missing day', async ({ page }) => {
  await page.goto('./#/counters');
  await page.getByRole('link', { name: 'Dodaj licznik' }).click();
  await page.getByLabel('Nazwa').fill('Kawa');
  await page.getByLabel('Liczę od dnia').fill(dayKey(5));
  await page.getByRole('button', { name: 'Maksimum' }).click();
  await page.getByLabel('Wartość limitu').fill('3');
  await page.getByRole('button', { name: 'dzień', exact: true }).click();
  await page.getByRole('button', { name: 'Zapisz licznik' }).click();

  const remind = page.getByRole('region', { name: 'Wpis za wczoraj' });
  await expect(remind).toContainText('jeszcze nie uzupełniony');

  await page.getByRole('button', { name: 'Dziś' }).click();
  const plus = page.getByRole('button', { name: '+1: Kawa' });
  await plus.click();
  await expect(page.getByRole('status')).toContainText('Kawa: dziś 1');
  await page.getByRole('button', { name: 'Cofnij' }).click();
  await expect(page.getByRole('link', { name: /Kawa/ })).toContainText('0');
  await plus.click();
  await plus.click();
  await expect(page.getByRole('link', { name: /Kawa/ })).toContainText('dziś 2 z 3');

  await remind.getByRole('link', { name: 'Uzupełnij' }).click();
  await expect(page.getByRole('heading', { name: 'Wpis za wczoraj' })).toBeVisible();
  await page.getByRole('button', { name: 'Więcej: Kawa' }).click();
  await page.getByRole('button', { name: 'Więcej: Kawa' }).click();
  await page.getByLabel('Notatka (opcjonalnie)').fill('spotkanie');
  await page.getByRole('button', { name: /^Zapisz wpis za/ }).click();
  await expect(page.getByRole('heading', { name: 'Liczniki' })).toBeVisible();
  await expect(remind).toHaveCount(0);

  await page.getByRole('link', { name: /Kawa/ }).click();
  await expect(page.getByRole('heading', { name: 'Kawa' })).toBeVisible();
  await expect(page.getByText('Limit: 3 na dzień')).toBeVisible();
  await page.getByRole('link', { name: /Historia wpisów/ }).click();
  const days = page.getByRole('region', { name: 'Dni' });
  await expect(days.getByRole('button').filter({ hasText: 'spotkanie' })).toContainText('2 szt.');
  const missing = days.getByRole('button').filter({ hasText: 'brak wpisu' });
  // Days 2-5 ago have no entry; the list shows the current month.
  const expected = [2, 3, 4, 5].filter((n) => dayKey(n).slice(0, 7) === dayKey(0).slice(0, 7)).length;
  await expect(missing).toHaveCount(expected);
  if (expected > 0) {
    await missing.first().click();
    await page.getByRole('region', { name: /^Wpis za/ }).getByRole('button', { name: 'Zapisz' }).click();
    await expect(missing).toHaveCount(expected - 1);
  }
});

test('imports counters from a backup and shows statistics with an AI summary', async ({ page }, testInfo) => {
  await useApiKey(page);
  let asked: Record<string, unknown> | null = null;
  await mockAnthropic(page, async (route, body) => {
    asked = body;
    await route.fulfill({
      status: 200,
      headers: CORS,
      json: {
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [{ type: 'text', text: 'Najwięcej drinków w weekendy.' }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 300, output_tokens: 20 },
      },
    });
  });
  // 60 days: 2 on Fridays and Saturdays, 0 otherwise.
  const entries = Array.from({ length: 60 }, (_, i) => {
    const date = dayKey(60 - i);
    const weekday = new Date(`${date}T12:00:00`).getDay();
    const value = weekday === 5 || weekday === 6 ? 2 : 0;
    return { id: `d|${date}`, counterId: 'd', date, value, taps: [], source: 'import', updatedAt: '2026-01-01T00:00:00Z' };
  });
  const backup = {
    app: 'caloreo',
    version: 4,
    exportedAt: new Date().toISOString(),
    meals: [],
    counters: [
      {
        id: 'd',
        name: 'Drink',
        unit: 'szt.',
        color: '#A9480C',
        order: 0,
        limit: { kind: 'max', amount: 6, period: 'week' },
        start: null,
        since: dayKey(60),
        archived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    counterEntries: entries,
  };
  const file = testInfo.outputPath('liczniki.json');
  await writeFile(file, JSON.stringify(backup));

  await page.goto('./#/settings');
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText('liczniki: 1 (wpisy: 60)')).toBeVisible();

  await page.getByRole('link', { name: 'Liczniki' }).click();
  await expect(page.getByRole('region', { name: 'Wpis za wczoraj' })).toHaveCount(0);
  const total = entries.reduce((s, e) => (e.date >= `${dayKey(0).slice(0, 4)}-01-01` ? s + e.value : s), 0);
  await expect(page.getByRole('link', { name: /Drink/ })).toContainText(String(total));
  await expect(page.getByRole('link', { name: /Drink/ })).toContainText('koniec roku: ok.');

  await page.getByRole('link', { name: /Drink/ }).click();
  await expect(page.getByText('Koniec roku, tempo 30 dni')).toBeVisible();
  await expect(page.getByText(/Bez: drink/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Średnio w dniu tygodnia' })).toContainText('Pt');
  const insights = page.getByRole('region', { name: 'Wnioski' });
  await expect(insights).toContainText('Najwięcej w');
  await insights.getByRole('button', { name: 'Opisz słowami (AI)' }).click();
  await expect(insights.getByRole('status')).toHaveText('Najwięcej drinków w weekendy.');
  expect(JSON.stringify(asked)).toContain('srednio_wg_dnia_tygodnia');
});
