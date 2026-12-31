import { expect, test } from '../src/fixtures.ts';

test('adds todos in order', async ({ todoPage }) => {
  await todoPage.add('Buy milk', 'Walk the dog');
  await expect(todoPage.titles).toHaveText(['Buy milk', 'Walk the dog']);
  await expect(todoPage.count).toHaveText('2 items left');
  await expect(todoPage.input).toBeEmpty();
});

test('completing a todo lowers the remaining count', async ({ todoPage }) => {
  await todoPage.add('Buy milk', 'Walk the dog');
  await todoPage.complete('Buy milk');
  await expect(todoPage.item('Buy milk')).toHaveClass(/completed/);
  await expect(todoPage.count).toHaveText('1 item left');
});

test('renames a todo', async ({ todoPage }) => {
  await todoPage.add('Buy milk');
  await todoPage.rename('Buy milk', 'Buy oat milk');
  await expect(todoPage.titles).toHaveText(['Buy oat milk']);
});

test('removes a todo', async ({ todoPage }) => {
  await todoPage.add('Buy milk', 'Walk the dog');
  await todoPage.remove('Buy milk');
  await expect(todoPage.titles).toHaveText(['Walk the dog']);
});

test('filters by status', async ({ todoPage }) => {
  await todoPage.add('Buy milk', 'Walk the dog');
  await todoPage.complete('Buy milk');
  await todoPage.show('Active');
  await expect(todoPage.titles).toHaveText(['Walk the dog']);
  await todoPage.show('Completed');
  await expect(todoPage.titles).toHaveText(['Buy milk']);
});

test('clears completed todos', async ({ todoPage }) => {
  await todoPage.add('Buy milk', 'Walk the dog');
  await todoPage.complete('Buy milk');
  await todoPage.clearCompleted();
  await expect(todoPage.titles).toHaveText(['Walk the dog']);
});

test('keeps todos after a reload', async ({ todoPage }) => {
  await todoPage.add('Buy milk', 'Walk the dog');
  await todoPage.complete('Buy milk');
  await todoPage.page.reload();
  await expect(todoPage.titles).toHaveText(['Buy milk', 'Walk the dog']);
  await expect(todoPage.item('Buy milk')).toHaveClass(/completed/);
  await expect(todoPage.item('Walk the dog')).not.toHaveClass(/completed/);
});
