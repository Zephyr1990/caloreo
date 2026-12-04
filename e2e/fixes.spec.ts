import { expect, test } from '@playwright/test';
import { analysisMessage, CORS, dateKey, mockAnthropic, putRecords, seedMeals, seedWeights, useApiKey, useBody } from './helpers';

const BREAD = { name: 'Chleb na zakwasie', portion: '2 kromki', grams: 100, kcal: 250, protein_g: 8, fat_g: 1, carbs_g: 50 };
const HAM = { name: 'Szynka', portion: '2 plastry', grams: 30, kcal: 40, protein_g: 6, fat_g: 2, carbs_g: 0 };

test('a correction offers to remember a product, which the next analysis gets as a fact', async ({ page }) => {
  await useApiKey(page);
  const bodies: { messages: { content: { type: string; text?: string }[] }[] }[] = [];
  await mockAnthropic(page, async (route, body) => {
    bodies.push(body as (typeof bodies)[number]);
    const bread = bodies.length === 1 ? BREAD : { ...BREAD, grams: 70, kcal: 170 };
    await route.fulfill({ status: 200, headers: CORS, json: analysisMessage('Kanapki z szynką', [bread, HAM]) });
  });

  await page.goto('./');
  await page.getByRole('button', { name: 'Wpisz posiłek ręcznie' }).click();
  await page.getByLabel('Opis (mów lub pisz)').fill('dwie kanapki z szynką');
  await page.getByRole('button', { name: 'Policz kalorie' }).click();
  await page.getByLabel('Coś się nie zgadza?').fill('kromka ma 35 g');
  await page.getByRole('button', { name: 'Popraw i przelicz' }).click();

  const remember = page.getByRole('region', { name: 'Zapamiętać na przyszłość?' });
  await expect(remember).toContainText('Chleb na zakwasie: 2 kromki = 170 kcal');
  await remember.getByRole('button', { name: 'Zapamiętaj' }).click();
  await expect(remember.getByRole('status')).toContainText('Zapamiętano w Moich produktach: Chleb na zakwasie');
  await page.getByRole('button', { name: /Zapisz posiłek/ }).click();
  await expect(page.getByRole('heading', { name: 'Dziś' })).toBeVisible();

  await page.goto('./#/settings');
  await page.getByRole('link', { name: /Moje produkty/ }).click();
  const list = page.getByRole('region', { name: 'Produkty' });
  await expect(list).toContainText('Chleb na zakwasie');
  await expect(list).toContainText('170 kcal');

  await page.getByRole('button', { name: 'Dodaj produkt' }).click();
  await page.getByRole('button', { name: 'Anuluj' }).click();
  await expect(list.getByRole('button')).toHaveCount(1);
  await page.getByRole('button', { name: 'Dodaj produkt' }).click();
  const form = page.getByRole('group', { name: 'Edycja: nowy produkt' });
  await form.getByLabel('Nazwa').fill('Ser gouda');
  await form.getByLabel('Porcja').fill('1 plaster');
  await form.getByLabel('Waga porcji (g)').fill('15');
  await form.getByRole('button', { name: 'Zapisz' }).click();
  await expect(list).toContainText('Ser gouda');
  await expect(list).toContainText('do uzupełnienia');

  await page.goto('./');
  await page.getByRole('button', { name: 'Wpisz posiłek ręcznie' }).click();
  await page.getByLabel('Opis (mów lub pisz)').fill('kanapka');
  await page.getByRole('button', { name: 'Policz kalorie' }).click();
  await expect(page.getByRole('heading', { name: 'Sprawdź i zapisz' })).toBeVisible();
  const text = bodies.at(-1)?.messages[0].content.at(-1)?.text ?? '';
  expect(text).toContain('Moje produkty użytkownika');
  expect(text).toContain('"name":"Chleb na zakwasie","portion":"2 kromki","grams":70,"kcal":170');
  // A product without calories is not sent.
  expect(text).not.toContain('Ser gouda');
});

test('a past day adds to that day, with a banner and a way back to today', async ({ page }) => {
  await page.goto(`./#/day/${dateKey(2)}`);
  await expect(page.getByText('Cel tego dnia:')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Wróć do dziś' })).toBeVisible();
  await page.getByRole('button', { name: /^Dodaj do / }).click();
  await expect(page.getByText('Dodajesz do:')).toBeVisible();
  await page.getByRole('button', { name: 'Zmień na dziś' }).click();
  await expect(page.getByText('Dodajesz do:')).toHaveCount(0);
});

test('history shows each day against its own saved goal', async ({ page }) => {
  await page.goto('./');
  await putRecords(page, 'dayGoals', [{ date: dateKey(1), kcal: 1500, source: 'manual', savedAt: '' }]);
  await seedMeals(page, [
    { id: 'a', name: 'Obiad', daysAgo: 1, time: '13:00', kcal: 1400 },
    { id: 'b', name: 'Obiad', daysAgo: 2, time: '13:00', kcal: 1900 },
  ]);
  await page.getByRole('link', { name: 'Historia' }).click();
  await expect(page.getByText('cel tego dnia')).toBeVisible();
  const yesterday = page.getByRole('link', { name: /1 400 kcal|1400 kcal/ }).first();
  await expect(yesterday).toContainText('cel 1 500');
});

test('a plan that stopped being realistic proposes changes', async ({ page }) => {
  await useBody(page, { startDaysAgo: 14, startWeight: 90, targetWeight: 80, targetInDays: 60 });
  await page.goto('./');
  await seedWeights(page, [{ daysAgo: 0, kg: 89.5 }]);
  await seedMeals(
    page,
    [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `m${d}`, name: `Dzień ${d}`, daysAgo: d, time: '13:00', kcal: 3800 })),
  );
  await page.getByRole('link', { name: 'Waga' }).click();
  const card = page.getByRole('region', { name: 'Plan przestaje być realny' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('polecane');
  await card.getByRole('button', { name: 'Zastosuj od dziś' }).click();
  await expect(card).toHaveCount(0);
});
