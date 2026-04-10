/**
 * TodoMVC Playwright Tests
 *
 * Demonstrates the framework using native Playwright test runner.
 */

import { test, expect } from '@playwright/test';

const TODO_URL = process.env.TODOMVC_BASE_URL || 'https://todomvc.com/examples/react/dist/';

test.describe('TodoMVC', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(TODO_URL);
  });

  test('should add a new todo item', async ({ page }) => {
    await page.fill('.new-todo', 'Buy groceries');
    await page.press('.new-todo', 'Enter');

    const todos = page.locator('.todo-list li');
    await expect(todos).toHaveCount(1);
    await expect(todos.first()).toContainText('Buy groceries');
  });

  test('should mark a todo as completed', async ({ page }) => {
    await page.fill('.new-todo', 'Buy groceries');
    await page.press('.new-todo', 'Enter');

    await page.click('.todo-list li .toggle');

    const todoItem = page.locator('.todo-list li');
    await expect(todoItem).toHaveClass(/completed/);
  });

  test('should delete a todo item', async ({ page }) => {
    await page.fill('.new-todo', 'Buy groceries');
    await page.press('.new-todo', 'Enter');
    await page.fill('.new-todo', 'Clean the house');
    await page.press('.new-todo', 'Enter');

    const firstItem = page.locator('.todo-list li').first();
    await firstItem.hover();
    await firstItem.locator('.destroy').click();

    const todos = page.locator('.todo-list li');
    await expect(todos).toHaveCount(1);
    await expect(todos.first()).toContainText('Clean the house');
  });

  test('should filter active items', async ({ page }) => {
    await page.fill('.new-todo', 'Buy groceries');
    await page.press('.new-todo', 'Enter');
    await page.fill('.new-todo', 'Clean the house');
    await page.press('.new-todo', 'Enter');

    // Complete first item
    await page.locator('.todo-list li .toggle').first().click();

    // Filter by active
    await page.click('.filters a[href="#/active"]');

    const todos = page.locator('.todo-list li');
    await expect(todos).toHaveCount(1);
    await expect(todos.first()).toContainText('Clean the house');
  });

  test('should show correct remaining count', async ({ page }) => {
    await page.fill('.new-todo', 'Item 1');
    await page.press('.new-todo', 'Enter');
    await page.fill('.new-todo', 'Item 2');
    await page.press('.new-todo', 'Enter');
    await page.fill('.new-todo', 'Item 3');
    await page.press('.new-todo', 'Enter');

    // Complete one item
    await page.locator('.todo-list li .toggle').first().click();

    const count = page.locator('.todo-count');
    await expect(count).toContainText('2');
  });
});
