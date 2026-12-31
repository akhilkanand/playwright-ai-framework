import { expect, test } from '@playwright/test';

// A page of its own, so the demo keeps working when you point the framework at your app.
test.beforeEach(({ page }) =>
  page.setContent('<h1>todos</h1><input placeholder="What needs to be done?"><p data-testid="todo-count">1 item left</p>'),
);

test('outdated locator', async ({ page }) => {
  await page.getByPlaceholder('Add a task').fill('Buy milk', { timeout: 2_000 });
});

test('same outdated locator in another test', async ({ page }) => {
  await page.getByPlaceholder('Add a task').fill('Walk the dog', { timeout: 2_000 });
});

test('wrong remaining count', async ({ page }) => {
  await expect(page.getByTestId('todo-count')).toHaveText('2 items left', { timeout: 2_000 });
});
