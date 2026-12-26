import { expect, test } from '../src/fixtures.ts';

test('outdated locator', async ({ todoPage }) => {
  await todoPage.page.getByPlaceholder('Add a task').fill('Buy milk', { timeout: 2_000 });
});

test('same outdated locator in another test', async ({ todoPage }) => {
  await todoPage.page.getByPlaceholder('Add a task').fill('Walk the dog', { timeout: 2_000 });
});

test('wrong remaining count', async ({ todoPage }) => {
  await todoPage.add('Buy milk');
  await expect(todoPage.count).toHaveText('2 items left', { timeout: 2_000 });
});
