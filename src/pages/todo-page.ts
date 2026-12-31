import type { Locator, Page } from '@playwright/test';

export class TodoPage {
  readonly page: Page;
  readonly input: Locator;
  readonly items: Locator;
  readonly titles: Locator;
  readonly count: Locator;

  constructor(page: Page) {
    this.page = page;
    this.input = page.getByPlaceholder('What needs to be done?');
    this.items = page.getByTestId('todo-item');
    this.titles = page.getByTestId('todo-title');
    this.count = page.getByTestId('todo-count');
  }

  async goto() {
    await this.page.goto('./');
  }

  async add(...titles: string[]) {
    for (const title of titles) {
      await this.input.fill(title);
      await this.input.press('Enter');
    }
  }

  item(title: string) {
    return this.items.filter({ hasText: title });
  }

  async complete(title: string) {
    await this.item(title).getByRole('checkbox').check();
  }

  async rename(from: string, to: string) {
    await this.item(from).getByTestId('todo-title').dblclick();
    const editor = this.page.getByRole('textbox', { name: 'Edit' });
    await editor.fill(to);
    await editor.press('Enter');
  }

  async remove(title: string) {
    await this.item(title).hover();
    await this.item(title).getByRole('button', { name: 'Delete' }).click();
  }

  async show(filter: 'All' | 'Active' | 'Completed') {
    await this.page.getByRole('link', { name: filter }).click();
  }

  async clearCompleted() {
    await this.page.getByRole('button', { name: 'Clear completed' }).click();
  }
}
