/**
 * TodoMVC Step Definitions
 *
 * Cucumber step definitions for TodoMVC scenarios.
 */

import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { TodoMvcWorld } from '../support/world';

// ─── Navigation ─────────────────────────────────────────

Given('I am on the TodoMVC app', async function (this: TodoMvcWorld) {
  await this.todoPage.goto();
});

// ─── Add ────────────────────────────────────────────────

When('I add a todo {string}', async function (this: TodoMvcWorld, text: string) {
  await this.todoPage.addTodo(text);
});

// ─── Toggle ─────────────────────────────────────────────

When('I toggle todo item {int}', async function (this: TodoMvcWorld, index: number) {
  await this.todoPage.toggleTodo(index - 1); // 1-based in Gherkin → 0-based
});

When('I toggle all todos', async function (this: TodoMvcWorld) {
  await this.todoPage.toggleAll();
});

// ─── Delete ─────────────────────────────────────────────

When('I delete todo item {int}', async function (this: TodoMvcWorld, index: number) {
  await this.todoPage.deleteTodo(index - 1);
});

When('I clear completed todos', async function (this: TodoMvcWorld) {
  await this.todoPage.clearCompleted();
});

// ─── Filter ─────────────────────────────────────────────

When('I filter by {string}', async function (this: TodoMvcWorld, filter: string) {
  switch (filter.toLowerCase()) {
    case 'all':
      await this.todoPage.filterAll();
      break;
    case 'active':
      await this.todoPage.filterActive();
      break;
    case 'completed':
      await this.todoPage.filterCompleted();
      break;
    default:
      throw new Error(`Unknown filter: ${filter}`);
  }
});

// ─── Assertions ─────────────────────────────────────────

Then('I should see {int} todo item(s)', async function (this: TodoMvcWorld, expected: number) {
  const count = await this.todoPage.getTodoCount();
  expect(count).toBe(expected);
});

Then('the todo {string} should be visible', async function (this: TodoMvcWorld, text: string) {
  const todos = await this.todoPage.getTodoTexts();
  expect(todos).toContain(text);
});

Then('todo item {int} should be completed', async function (this: TodoMvcWorld, index: number) {
  const completed = await this.todoPage.isCompleted(index - 1);
  expect(completed).toBe(true);
});

Then('todo item {int} should not be completed', async function (this: TodoMvcWorld, index: number) {
  const completed = await this.todoPage.isCompleted(index - 1);
  expect(completed).toBe(false);
});

Then('all todos should be completed', async function (this: TodoMvcWorld) {
  const count = await this.todoPage.getTodoCount();
  for (let i = 0; i < count; i++) {
    const completed = await this.todoPage.isCompleted(i);
    expect(completed).toBe(true);
  }
});
