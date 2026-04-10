/**
 * TodoMVC Page Object
 *
 * Encapsulates all interactions with the TodoMVC application.
 * Extends BaseWebPage for shared web utilities.
 */

import { Page } from '@playwright/test';
import { BaseWebPage } from '../../../shared/core/pages';
import { todoSelectors } from '../config';

export class TodoPage extends BaseWebPage {
  private selectors = todoSelectors;

  constructor(page: Page) {
    super(page);
  }

  /** Navigate to the TodoMVC app */
  async goto(): Promise<void> {
    const url = process.env.TODOMVC_BASE_URL || 'https://todomvc.com/examples/react/dist/';
    await this.page.goto(url);
    await this.page.waitForSelector(this.selectors.newTodoInput);
  }

  /** Add a new todo item */
  async addTodo(text: string): Promise<void> {
    await this.page.fill(this.selectors.newTodoInput, text);
    await this.page.press(this.selectors.newTodoInput, 'Enter');
  }

  /** Get all visible todo item texts */
  async getTodoTexts(): Promise<string[]> {
    return this.page.locator(this.selectors.todoLabel).allTextContents();
  }

  /** Get count of visible todo items */
  async getTodoCount(): Promise<number> {
    return this.page.locator(this.selectors.todoItem).count();
  }

  /** Get the remaining items count from the footer */
  async getRemainingCount(): Promise<string> {
    const countEl = this.page.locator(this.selectors.todoCount);
    return (await countEl.textContent()) || '';
  }

  /** Toggle a todo item by its index (0-based) */
  async toggleTodo(index: number): Promise<void> {
    await this.page.locator(this.selectors.todoToggle).nth(index).click();
  }

  /** Delete a todo item by its index (0-based) */
  async deleteTodo(index: number): Promise<void> {
    const item = this.page.locator(this.selectors.todoItem).nth(index);
    await item.hover();
    await item.locator('.destroy').click();
  }

  /** Filter by All */
  async filterAll(): Promise<void> {
    await this.page.click(this.selectors.filters.all);
  }

  /** Filter by Active */
  async filterActive(): Promise<void> {
    await this.page.click(this.selectors.filters.active);
  }

  /** Filter by Completed */
  async filterCompleted(): Promise<void> {
    await this.page.click(this.selectors.filters.completed);
  }

  /** Click "Clear completed" button */
  async clearCompleted(): Promise<void> {
    await this.page.click(this.selectors.clearCompleted);
  }

  /** Toggle all items using the toggle-all checkbox */
  async toggleAll(): Promise<void> {
    await this.page.locator(this.selectors.toggleAll).click({ force: true });
  }

  /** Check if a todo item at index is completed */
  async isCompleted(index: number): Promise<boolean> {
    const item = this.page.locator(this.selectors.todoItem).nth(index);
    const className = await item.getAttribute('class');
    return className?.includes('completed') ?? false;
  }

  /** Check if the main section is visible (at least one todo exists) */
  async hasTodos(): Promise<boolean> {
    return this.page.locator(this.selectors.main).isVisible();
  }
}
